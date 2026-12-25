import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createUsData, PER_DAY } from '../scripts/alpha-vantage.ts'
import { upcomingFor } from '../src/lib/dividendPlan.ts'
import { fetchUsPrices, parseUsStocks } from '../src/lib/finmindUs.ts'
import { describeUpcoming } from '../src/lib/upcoming.ts'
import {
  parseEarnings,
  parseEtfProfile,
  parseUpcomingDividends,
  parseUsIncome,
  parseUsSheets,
  toUpcoming,
  toUsValuations,
} from '../src/lib/usFundamentals.ts'
import { toFinancials } from '../src/lib/statements.ts'

const DAY = 24 * 3_600_000
let root
before(async () => {
  root = await mkdtemp(join(tmpdir(), 'stock-lens-us-'))
})
after(() => rm(root, { recursive: true }))

function service(name, answer, key = 'secret') {
  const state = { time: Date.parse('2026-12-25T00:00:00Z'), sent: [], waits: 0 }
  const read = createUsData({
    folder: join(root, name),
    key: async () => key ?? undefined,
    now: () => state.time,
    wait: async (ms) => {
      state.waits += 1
      state.time += ms
    },
    fetch: async (url) => {
      state.sent.push(new URL(url).searchParams)
      return new Response(JSON.stringify(answer(state.sent.length)))
    },
  })
  return { state, read }
}

test('美股資料存檔後不重複查詢，過期才更新，每秒最多一次', async () => {
  const { state, read } = service('cache', (count) => ({ count }))
  const both = await Promise.all([read('EARNINGS', 'AAPL'), read('EARNINGS', 'AAPL')])
  assert.deepEqual(both.map(({ data }) => data.count), [1, 1])
  await read('DIVIDENDS', 'BRK.B')
  assert.equal(state.sent[1].get('symbol'), 'BRK-B')
  assert.ok(state.waits > 0)
  state.time += 3 * DAY
  assert.equal((await read('EARNINGS', 'AAPL')).data.count, 3)
})

test('每天的次數用完時改用存檔並說明，沒有存檔才回報錯誤', async () => {
  const { state, read } = service('limit', () => ({ ok: true }))
  for (let index = 0; index < PER_DAY; index += 1) await read('ETF_PROFILE', `A${index}`)
  await assert.rejects(read('ETF_PROFILE', 'B'), /用完/)
  state.time += DAY
  assert.deepEqual((await read('ETF_PROFILE', 'B')).data, { ok: true })

  const limited = service('told', (count) =>
    count === 1 ? { ok: true } : { Information: 'Our standard API rate limit is 25 requests per day.' },
  )
  await limited.read('EARNINGS', 'AAPL')
  limited.state.time += 5 * DAY
  const old = await limited.read('EARNINGS', 'AAPL')
  assert.deepEqual(old.data, { ok: true })
  assert.match(old.problem, /用完/)
  await assert.rejects(limited.read('EARNINGS', 'MSFT'), /用完/)
  assert.equal(limited.state.sent.length, 2, '官方說用完後不再送出')
})

test('沒有 key、不允許的項目和錯誤的代號不會送出查詢', async () => {
  const none = service('none', () => ({}), null)
  await assert.rejects(none.read('EARNINGS', 'AAPL'), /還沒有設定/)
  const { state, read } = service('rules', () => ({ 'Error Message': 'the parameter apikey is invalid or missing.' }))
  await assert.rejects(read('OVERVIEW', 'AAPL'), /不支援/)
  await assert.rejects(read('EARNINGS', '../x'), /代號格式/)
  assert.equal(state.sent.length, 0)
  await assert.rejects(read('EARNINGS', 'AAPL'), (error) => {
    assert.match(error.message, /ALPHA_VANTAGE_KEY/)
    assert.ok(!error.message.includes('secret'))
    return true
  })
})

const earning = (date, reported, eps) => ({ fiscalDateEnding: date, reportedDate: reported, reportedEPS: eps })
const EARNINGS = parseEarnings({
  quarterlyEarnings: [
    earning('2026-12-31', '2027-01-20', 'None'),
    earning('2026-09-30', '2026-10-21', '3'),
    earning('2026-06-30', '2026-07-21', '2'),
    earning('2026-03-31', '2026-04-21', '2'),
    earning('2025-12-31', '2026-01-21', '2'),
    earning('2025-09-30', '2025-10-21', '1'),
  ],
})

test('美股本益比只用當時已經公布的近四季 EPS', () => {
  assert.equal(EARNINGS.at(-1).date, '2026-09-30')
  const price = (date, close) => ({ date, close })
  const rows = toUsValuations(
    [price('2026-08-01', 70), price('2026-10-21', 90), price('2026-10-22', 90)],
    EARNINGS,
    [{ date: '2026-05-01', value: 0.9 }, { date: '2025-01-01', value: 5 }],
    '2026-01-01',
  )
  // 公布當天收盤後才知道，所以隔天才採用新的一季
  assert.deepEqual(rows.map(({ per }) => per), [70 / 7, 90 / 7, 90 / 9])
  assert.equal(rows[2].dividendYield, 1)
  assert.equal(toUsValuations([price('2026-02-01', 70)], EARNINGS, [], '2026-01-01')[0].per, null)
})

test('財報的 None 當成沒有揭露，閏年二月也能和去年比較', () => {
  const income = parseUsIncome({
    quarterlyReports: [
      { fiscalDateEnding: '2028-02-29', totalRevenue: '200', grossProfit: 'None', netIncome: '20' },
      { fiscalDateEnding: '2027-11-30', totalRevenue: '100', grossProfit: '50', netIncome: '10' },
    ],
  })
  assert.deepEqual(income.map(({ date }) => date), ['2027-11-30', '2028-02-28'])
  const sheets = parseUsSheets({
    quarterlyReports: [
      { fiscalDateEnding: '2027-11-30', totalAssets: '400', totalLiabilities: '100', totalShareholderEquity: '300' },
    ],
  })
  const [first, second] = toFinancials(income, sheets)
  assert.equal(first.grossMargin, 50)
  assert.equal(first.debtRatio, 25)
  assert.equal(second.grossMargin, null)
  assert.equal(second.netMargin, 10)
})

test('只列已經宣布、今天以後的美股除息，金額用美元', () => {
  const rows = parseUpcomingDividends(
    {
      data: [
        { ex_dividend_date: '2027-02-10', payment_date: '2027-03-10', amount: '1.69' },
        { ex_dividend_date: '2026-11-10', payment_date: '2026-12-10', amount: '1.69' },
        { ex_dividend_date: 'None', amount: '1' },
      ],
    },
    '2026-12-25',
  )
  assert.deepEqual(rows, [{ date: '2027-02-10', paid: '2027-03-10', amount: 1.69 }])
  const [item] = upcomingFor([toUpcoming('IBM', 'IBM', rows[0])], new Map([['IBM', 3]]), '2026-12-25')
  assert.equal(item.amount.toFixed(2), '5.07')
  assert.equal(describeUpcoming(item), '現金 1.69 美元')
})

test('美股 ETF 的比率換成百分比', () => {
  const profile = parseEtfProfile({
    net_assets: '1000',
    net_expense_ratio: '0.0018',
    dividend_yield: 'n/a',
    inception_date: '1999-03-10',
    holdings: [{ symbol: 'BRK-B', description: 'BERKSHIRE', weight: '0.05' }],
    sectors: [{ sector: 'ENERGY', weight: '0.005' }, { sector: 'REAL ESTATE', weight: '0.00' }],
  })
  assert.equal(profile.fee.toFixed(2), '0.18')
  assert.equal(profile.dividendYield, null)
  assert.deepEqual(profile.holdings, [{ code: 'BRK.B', name: 'BERKSHIRE', percent: 5 }])
  assert.deepEqual(profile.sectors, [{ name: '能源', percent: 0.5 }])
})

test('波克夏 B 股：清單用斜線，股價用減號，網站一律顯示成點', async () => {
  const row = (stock_id, date) => ({ date, stock_id, stock_name: 'Berkshire Hathaway Inc.', Subsector: '' })
  const stocks = parseUsStocks([row('BRK/B', '2026-12-25'), row('BRK/A', '2026-12-25'), row('BRK.B', '2019-01-10')])
  const names = stocks.filter(({ code }) => code.startsWith('BRK')).map(({ code, name }) => `${code} ${name}`)
  assert.deepEqual(names, ['BRK.A 波克夏 A 股', 'BRK.B 波克夏 B 股'])
  let asked
  await fetchUsPrices('BRK.B', '2026-01-01', async (url) => {
    asked = new URL(url).searchParams.get('data_id')
    return []
  })
  assert.equal(asked, 'BRK-B')
})
