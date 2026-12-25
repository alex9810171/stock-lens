import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import {
  fetchPrices,
  parseInstitutional,
  parseMonthlyRevenue,
  parsePrices,
  parseQuarterlyEps,
  parseIndexPrices,
  parseRates,
  parseValuations,
} from '../src/lib/finmind.ts'
import { parseUsPrices, parseUsStocks } from '../src/lib/finmindUs.ts'
import { toDailyPrices } from '../src/lib/prices.ts'

const parseDailyPrices = (rows) => toDailyPrices(parsePrices(rows))

const row = (date, close, spread, overrides = {}) => ({
  date,
  open: close,
  max: close,
  min: close,
  close,
  spread,
  Trading_Volume: 1000,
  ...overrides,
})

test('略過沒有成交價的日子', () => {
  const prices = parseDailyPrices([
    row('2024-10-29', 10, 0.5),
    row('2024-10-30', 0, 0, { Trading_Volume: 4 }),
    row('2024-10-31', 10, 0),
  ])
  assert.deepEqual(
    prices.map(({ date, change }) => [date, change]),
    [
      ['2024-10-29', 0.5],
      ['2024-10-31', 0],
    ],
  )
})

test('前一天沒有成交價時不計漲跌，也不當成除權息', () => {
  const prices = parseDailyPrices([
    row('2026-02-06', 10.05, 0.1),
    row('2026-02-09', 0, 0),
    row('2026-02-10', 10.15, 0),
    row('2026-02-11', 10.2, 0.05),
  ])
  assert.deepEqual(
    prices.map(({ change, adjusted }) => [change, adjusted]),
    [
      [0.1, false],
      [null, false],
      [0.05, false],
    ],
  )
})

test('除息日不當成平盤', () => {
  const [, exDividend] = parseDailyPrices([row('2026-12-09', 2120, 10), row('2026-12-10', 2110, 0)])
  assert.equal(exDividend.change, null)
  assert.equal(exDividend.adjusted, true)
})

test('股票分割日保留和參考價相比的漲跌', () => {
  const [, split] = parseDailyPrices([row('2025-06-10', 188.65, 1), row('2025-06-18', 47.57, 0.41)])
  assert.equal(split.change, 0.41)
  assert.equal(split.adjusted, true)
})

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})
const load = (code) => fetchPrices(code, '2026-01-01')

test('查詢失敗時顯示中文原因', async () => {
  globalThis.fetch = async () => new Response('{}', { status: 500 })
  await assert.rejects(load('T1'), /HTTP 500/)
  globalThis.fetch = async () => new Response('{}')
  await assert.rejects(load('T1'), /格式不正確/)
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }
  await assert.rejects(load('T1'), /查詢次數已用完，或是網路中斷/)
})

test('相同的查詢只送出一次，失敗後可以重試', async () => {
  let calls = 0
  let status = 500
  globalThis.fetch = async () => {
    calls += 1
    return new Response(JSON.stringify({ data: [row('2026-12-24', 10, 0.5)] }), { status })
  }
  await assert.rejects(load('T2'))
  status = 200
  const [first, second] = await Promise.all([load('T2'), load('T2')])
  assert.equal(first.length, 1)
  assert.equal(second.length, 1)
  await load('T2')
  assert.equal(calls, 2)
})

test('虧損時沒有本益比', () => {
  const rows = [
    { date: '2026-12-23', PER: 0, PBR: 0.64, dividend_yield: 0 },
    { date: '2026-12-24', PER: 21.58, PBR: 7.86, dividend_yield: 1.04 },
  ]
  assert.deepEqual(parseValuations(rows), [
    { date: '2026-12-23', per: null, pbr: 0.64, dividendYield: 0 },
    { date: '2026-12-24', per: 21.58, pbr: 7.86, dividendYield: 1.04 },
  ])
})

test('月營收使用所屬月份，不是公布月份', () => {
  const rows = [{ date: '2026-02-01', revenue: 100, revenue_year: 2026, revenue_month: 1 }]
  assert.deepEqual(parseMonthlyRevenue(rows), [{ month: '2026-01', revenue: 100 }])
})

const eps = (...dates) => dates.map((date) => ({ date, type: 'EPS', value: 1 }))
const epsDates = (rows) => parseQuarterlyEps(rows).map(({ date }) => date)

test('單季 EPS 排除半年報，只留最近一段連續的季度', () => {
  assert.deepEqual(
    epsDates(eps('2023-12-31', '2024-06-30', '2024-12-31', '2025-03-31', '2025-06-30')),
    ['2025-03-31', '2025-06-30'],
  )
  assert.deepEqual(epsDates(eps('2025-09-30', '2025-12-31')), ['2025-09-30', '2025-12-31'])
  assert.deepEqual(epsDates([]), [])
  assert.deepEqual(epsDates([{ date: '2025-09-30', type: 'Revenue', value: 1 }]), [])
})

test('法人合併成外資、投信、自營商', () => {
  const day = (name, buy, sell) => ({ date: '2026-12-24', name, buy, sell })
  assert.deepEqual(
    parseInstitutional([
      day('Foreign_Investor', 10, 4),
      day('Foreign_Dealer_Self', 1, 0),
      day('Investment_Trust', 0, 5),
      day('Dealer_self', 3, 1),
      day('Dealer_Hedging', 0, 4),
    ]),
    [{ date: '2026-12-24', foreign: 7, trust: -5, dealer: -2, total: 0 }],
  )
})

test('美股清單只留還在交易的，指數和 ETF 使用好讀的名稱', () => {
  const row = (code, name, subsector, date = '2026-12-25') => ({
    date,
    stock_id: code,
    stock_name: name,
    Subsector: subsector,
  })
  const stocks = parseUsStocks([
    row('AAPL', 'Apple Inc. Common Stock', 'Computer Manufacturing'),
    row('AAPL', 'Apple Old', 'Old', '2026-12-01'),
    row('GOOGL', 'Alphabet Inc. Class A Common Stock', 'Software'),
    row('VOO', 'Vanguard S&P 500 ETF', 'ETF'),
    row('XYZ', 'Some Trust ETF', 'ETF'),
    row('GONE', 'Delisted Inc.', 'n/a', '2019-01-10'),
    row('^GSPC', 'sp500', '', '2019-01-10'),
  ])
  const find = (code) => stocks.find((stock) => stock.code === code)
  assert.deepEqual(find('AAPL'), {
    code: 'AAPL',
    name: 'Apple Inc.',
    market: 'us',
    kind: 'stock',
    industry: '電腦及週邊設備',
  })
  assert.equal(find('GOOGL').name, 'Alphabet Inc. Class A')
  assert.deepEqual([find('VOO').name, find('VOO').kind], ['Vanguard S&P 500', 'etf'])
  assert.equal(find('XYZ').kind, 'etf')
  assert.equal(find('GONE'), undefined)
  assert.equal(find('^GSPC').name, 'S&P 500 指數')
})

test('美股漲跌用前一天收盤價計算，並保留還原價', () => {
  const day = (date, Close, Adj_Close) => ({ date, Open: 1, High: 2, Low: 1, Close, Adj_Close, Volume: 5 })
  const rows = parseUsPrices([day('2026-12-23', 100, 99), day('2026-12-24', 103, 103)])
  assert.deepEqual(rows.map(({ change, adjClose }) => [change, adjClose]), [[0, 99], [3, 103]])
})

test('匯率取即期買賣的中間價，沒有報價的日子略過', () => {
  const rate = (date, buy, sell) => ({ date, spot_buy: buy, spot_sell: sell })
  assert.deepEqual(parseRates([rate('2006-01-02', 0, 0), rate('2026-12-24', 32.995, 33.095)]), [
    { date: '2026-12-24', rate: 33.045 },
  ])
})

test('類股指數略過價格明顯錯誤的日子，成交量改用成交金額', () => {
  const row = (date, close, spread) => ({
    date,
    open: close,
    max: close,
    min: close,
    close,
    spread,
    Trading_Volume: 1,
    Trading_money: 5000,
  })
  // 2025-06-11 證交所是 643.65，來源寫成 1531.87
  const rows = [
    row('2025-06-09', 630, 1),
    row('2025-06-10', 633.54, 3.54),
    row('2025-06-11', 1531.87, 10.11),
    row('2025-06-12', 632.53, -11.12),
    row('2025-06-13', 630.53, -2),
  ]
  const dates = (list) => parseIndexPrices(list).map(({ date }) => date.slice(8))
  assert.deepEqual(dates(rows), ['09', '10', '12', '13'])
  // 隔天的漲跌仍然是官方公布的數字
  assert.equal(parseIndexPrices(rows)[2].change, -11.12)
  assert.equal(parseIndexPrices(rows)[0].volume, 5000)
  // 最新一天沒有隔天可以核對：幅度合理就保留，不合理就略過
  assert.deepEqual(dates(rows.slice(0, 4)), ['09', '10', '12'])
  assert.deepEqual(dates(rows.slice(0, 3)), ['09', '10'])
})
