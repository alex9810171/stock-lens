import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createUsage, TOTAL_PER_HOUR } from '../scripts/finmind-usage.ts'
import {
  chooseCodes,
  createRequester,
  downloadHistory,
  fillHistory,
  isIncomplete,
  PER_HOUR,
  rememberSplits,
} from '../scripts/save-history.ts'
import {
  savedDividends,
  savedEps,
  savedInstitutional,
  savedPrices,
  savedRevenue,
  savedStatements,
  savedValuations,
} from '../src/lib/historyFile.ts'

const MINUTE = 60_000

/** 用假的時鐘執行，不必真的等待 */
function simulate(respond) {
  let time = 0
  const sent = []
  const request = createRequester({
    fetch: async (url) => {
      sent.push(time)
      return respond(url, sent.length)
    },
    now: () => time,
    sleep: async (milliseconds) => {
      time += milliseconds
    },
    log: () => {},
  })
  return { request, sent }
}
const ok = (data = []) => new Response(JSON.stringify({ data }))

test('任何一小時內都不超過查詢上限', async () => {
  const { request, sent } = simulate(() => ok())
  for (let index = 0; index < PER_HOUR * 2 + 10; index += 1) await request('url')
  for (const [index, time] of sent.entries()) {
    if (index > 0) assert.ok(time - sent[index - 1] >= 1000)
    if (index >= PER_HOUR) assert.ok(time - sent[index - PER_HOUR] >= 60 * MINUTE)
  }
  // 沒有不必要的等待：第二批在第一批滿一小時後就開始
  assert.equal(sent[PER_HOUR], 60 * MINUTE)
})

test('額度用完或伺服器錯誤時等待後重試', async () => {
  const limited = simulate((_, count) => (count === 1 ? new Response('{}', { status: 402 }) : ok([1])))
  assert.deepEqual(await limited.request('url'), [1])
  assert.deepEqual(limited.sent, [0, 30 * MINUTE])

  const broken = simulate((_, count) => {
    if (count === 1) return new Response('', { status: 502 })
    if (count === 2) throw new TypeError('fetch failed')
    return count === 3 ? new Response('{"data": [1') : ok([1])
  })
  assert.deepEqual(await broken.request('url'), [1])
  assert.deepEqual(broken.sent, [0, 1 * MINUTE, 6 * MINUTE, 21 * MINUTE])
})

test('查詢條件有誤時不重試，一直失敗時停止', async () => {
  const wrong = simulate(() => new Response('{}', { status: 400 }))
  await assert.rejects(wrong.request('url'), /HTTP 400/)
  assert.equal(wrong.sent.length, 1)

  const banned = simulate(() => new Response('{}', { status: 403 }))
  await assert.rejects(banned.request('url'), /HTTP 403/)
  assert.equal(banned.sent.length, 3)
})

const stock = (close, volume, overrides = {}) => ({
  prices: [['2026-12-24', close, close, close, close, volume, 0]],
  valuations: [],
  revenue: [],
  eps: [],
  ...overrides,
})

test('網站用掉的額度也要算進去，被限制時兩邊都停止', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'stock-lens-'))
  let time = 1_000_000_000
  const now = () => time
  const site = createUsage(folder, 'site', now)
  const download = createUsage(folder, 'download', now)
  assert.equal(download.waitTime(), 0)

  for (let index = 0; index < TOTAL_PER_HOUR; index += 1) site.record()
  assert.equal(download.waitTime(), 60 * MINUTE)
  time += 60 * MINUTE
  assert.equal(download.waitTime(), 0)

  download.block()
  assert.equal(site.waitTime(), 30 * MINUTE)
  time += 30 * MINUTE
  assert.equal(site.waitTime(), 0)
  await rm(folder, { recursive: true })
})

test('先下載 ETF，再從成交金額最大的開始，略過已存檔的；指定股票時一律下載', () => {
  const stocks = new Map([
    ['1101', stock(30, 100)],
    ['2330', stock(2000, 100)],
    ['0050', stock(100, 100)],
    ['00625K', stock(null, 0)],
  ])
  assert.deepEqual(chooseCodes(stocks, [], new Set()), ['0050', '00625K', '2330', '1101'])
  assert.deepEqual(chooseCodes(stocks, [], new Set(['0050'])), ['00625K', '2330', '1101'])
  assert.deepEqual(chooseCodes(stocks, ['0050'], new Set(['0050'])), ['0050'])
  // 上櫃排在所有上市股票之後
  assert.deepEqual(chooseCodes(stocks, [], new Set(), new Set(['2330', '0050'])), [
    '00625K',
    '1101',
    '2330',
    '0050',
  ])
  assert.throws(() => chooseCodes(stocks, ['9999'], new Set()), /找不到上市或上櫃股票：9999/)
})

const ROWS = {
  TaiwanStockPrice: [
    { date: '2026-12-24', open: 2100, max: 2140, min: 2095, close: 2120, spread: 55, Trading_Volume: 9 },
  ],
  TaiwanStockPER: [{ date: '2026-12-24', PER: 0, PBR: 7.86, dividend_yield: 1.04 }],
  TaiwanStockMonthRevenue: [{ date: '2026-12-01', revenue: 500, revenue_year: 2026, revenue_month: 11 }],
  TaiwanStockFinancialStatements: [
    { date: '2026-09-30', type: 'EPS', value: 29.43 },
    { date: '2026-09-30', type: 'Revenue', value: 1000 },
    { date: '2026-09-30', type: 'IncomeAfterTaxes', value: 400 },
  ],
  TaiwanStockSplitPrice: [],
  TaiwanStockDividendResult: [
    {
      date: '2026-12-16',
      before_price: 2100,
      after_price: 2094,
      stock_and_cache_dividend: 6,
      stock_or_cache_dividend: '息',
    },
  ],
  TaiwanStockInstitutionalInvestorsBuySell: [
    { date: '2026-12-24', name: 'Foreign_Investor', buy: 10, sell: 4 },
    { date: '2026-12-24', name: 'Investment_Trust', buy: 0, sell: 5 },
  ],
}

test('存檔後讀回相同的資料', async () => {
  const request = async (url) => ROWS[new URL(url).searchParams.get('dataset')]
  const complete = stock(1, 1, { eps: [['2026Q3', 78.75]] })
  const history = JSON.parse(JSON.stringify(await downloadHistory('2330', complete, request)))
  assert.deepEqual(savedPrices(history), [
    { date: '2026-12-24', open: 2100, high: 2140, low: 2095, close: 2120, volume: 9, change: 55 },
  ])
  assert.deepEqual(savedValuations(history), [
    { date: '2026-12-24', per: null, pbr: 7.86, dividendYield: 1.04 },
  ])
  assert.deepEqual(savedRevenue(history), [{ month: '2026-11', revenue: 500 }])
  assert.deepEqual(savedEps(history), [{ date: '2026-09-30', eps: 29.43 }])
  assert.deepEqual(savedInstitutional(history), [
    { date: '2026-12-24', foreign: 6, trust: -5, dealer: 0, total: 1 },
  ])
  assert.deepEqual(savedDividends(history), [
    { date: '2026-12-16', kind: '息', before: 2100, after: 2094, value: 6 },
  ])
  // 沒有揭露的項目是 null，不能當成 0
  assert.deepEqual(savedStatements(history), [
    {
      date: '2026-09-30',
      revenue: 1000,
      grossProfit: null,
      operatingIncome: null,
      preTaxIncome: null,
      netIncome: 400,
      parentIncome: null,
    },
  ])
})

test('舊檔案只補缺少的項目，原本的資料不變', async () => {
  const datasets = []
  const request = async (url) => {
    const dataset = new URL(url).searchParams.get('dataset')
    datasets.push(dataset)
    return ROWS[dataset]
  }
  const old = { prices: [['2026-12-24', 1, 1, 1, 1, 1, 0]], valuations: [], revenue: [], eps: [], institutional: [] }
  assert.equal(isIncomplete(old), true)
  const complete = stock(1, 1, { eps: [['2026Q3', 78.75]] })
  const filled = await fillHistory('2330', complete, old, request)
  assert.deepEqual(datasets, [
    'TaiwanStockDividendResult',
    'TaiwanStockFinancialStatements',
    'TaiwanStockSplitPrice',
  ])
  assert.equal(isIncomplete(filled), false)
  assert.equal(filled.prices, old.prices)
  assert.deepEqual([filled.eps.length, filled.dividends.length, filled.statements.length], [1, 1, 1])

  datasets.length = 0
  await fillHistory('0050', stock(1, 1), old, request)
  assert.deepEqual(datasets, ['TaiwanStockDividendResult', 'TaiwanStockSplitPrice'])
})

test('股價停牌後跳動、又沒有紀錄可以解釋時，才查詢減資', async () => {
  const queries = []
  const reduction = {
    date: '2022-10-31',
    ClosingPriceonTheLastTradingDay: 268,
    PostReductionReferencePrice: 334.15,
  }
  const respond = async (url) => {
    const { dataset, data_id: code } = Object.fromEntries(new URL(url).searchParams)
    queries.push([dataset, code])
    return dataset === 'TaiwanStockCapitalReductionReferencePrice' ? [reduction] : []
  }
  const request = rememberSplits(respond)
  const file = (...prices) => ({
    prices: prices.map(([date, close, change]) => [date, close, close, close, close, 1, change]),
    valuations: [],
    revenue: [],
    eps: [],
    institutional: [],
    dividends: [],
    statements: [],
  })
  const halted = file(['2022-10-19', 268, 1], ['2022-10-31', 367, 0])
  assert.deepEqual((await fillHistory('2327', stock(1, 1), halted, request)).reductions, [
    ['2022-10-31', 268, 334.15],
  ])
  // 連假後有參考價，或沒有停牌時不查詢
  const holiday = file(['2022-01-26', 268, 1], ['2022-02-07', 270, 2])
  assert.deepEqual((await fillHistory('2330', stock(1, 1), holiday, request)).reductions, [])
  assert.deepEqual(queries, [
    ['TaiwanStockSplitPrice', undefined],
    ['TaiwanStockCapitalReductionReferencePrice', '2327'],
  ])
})

test('ETF 只查詢股價、三大法人和除權息，沒有股價時不存檔', async () => {
  const datasets = []
  const request = async (url) => {
    const dataset = new URL(url).searchParams.get('dataset')
    datasets.push(dataset)
    return ROWS[dataset]
  }
  const history = await downloadHistory('0050', stock(1, 1), request)
  assert.deepEqual(datasets, [
    'TaiwanStockPrice',
    'TaiwanStockDividendResult',
    'TaiwanStockSplitPrice',
    'TaiwanStockInstitutionalInvestorsBuySell',
  ])
  assert.deepEqual([history.valuations, history.revenue, history.eps], [[], [], []])
  assert.equal(await downloadHistory('0050', stock(1, 1), async () => []), null)
})
