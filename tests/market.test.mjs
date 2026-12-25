import assert from 'node:assert/strict'
import { test } from 'node:test'
import { periodLabel } from '../src/lib/dates.ts'
import { toQuarterlyEps, withRevenueGrowth } from '../src/lib/fundamentals.ts'
import { loadRows, mergeRows } from '../src/lib/market.ts'
import { toDailyPrices } from '../src/lib/prices.ts'
import { allowsFinmind, isLocal } from '../src/lib/source.ts'
import { storedEps, storedPrices, storedRevenue } from '../src/lib/stockFile.ts'

const file = {
  prices: [
    ['2026-12-22', 10, 10, 10, 10, 1000, 0.5],
    ['2026-12-23', null, null, null, null, 0, 0],
    ['2026-12-24', 11, 11, 11, 11, 1000, 0],
  ],
  valuations: [],
  revenue: [
    ['2026-10', 200, null],
    ['2026-11', 300, 240],
  ],
  eps: [
    ['2026Q3', 1.23],
    ['2026Q4', 1.5],
    ['2027Q1', 0.4],
    ['2027Q3', 0.9],
  ],
}

const source = (finmind) => ({
  stored: (stored) => stored.prices.map(([date]) => ({ date, from: '累積' })),
  saved: (history) => history.prices.map(([date]) => ({ date, from: '存檔' })),
  finmind,
  periodOf: (row) => row.date,
})
const history = async () => [
  { date: '2026-12-21', from: 'FinMind' },
  { date: '2026-12-22', from: 'FinMind' },
]
const only = (twse) => ({ twse, history: null })
const never = () => assert.fail('不應該查詢 FinMind')
const summary = (loaded) => loaded.rows.map(({ date, from }) => `${date.slice(8)} ${from}`)

test('公開的網站只使用累積的資料', async () => {
  const request = ['2330', '2026-12-23', true]
  const loaded = await loadRows(source(never), only(file), request, false)
  assert.deepEqual(summary(loaded), ['23 累積', '24 累積'])
  assert.deepEqual(await loadRows(source(never), only(null), request, false), { rows: [] })
})

test('公開版預設不查詢 FinMind，打開開關也不算本機版', () => {
  for (const value of [undefined, '', 'false', '1', 'TRUE']) {
    assert.equal(allowsFinmind({ DEV: false, VITE_PUBLIC_FINMIND: value }), false)
  }
  assert.equal(allowsFinmind(undefined), false)

  const opened = { DEV: false, VITE_PUBLIC_FINMIND: 'true' }
  assert.equal(allowsFinmind(opened), true)
  assert.equal(isLocal(opened), false)

  assert.equal(allowsFinmind({ DEV: true }), true)
  assert.equal(isLocal({ DEV: true }), true)
})

test('本機點開該功能後，才用 FinMind 補上歷史資料', async () => {
  const closed = ['2330', '2026-12-01', false]
  assert.deepEqual(summary(await loadRows(source(never), only(file), closed, true)), [
    '22 累積',
    '23 累積',
    '24 累積',
  ])
  assert.equal(await loadRows(source(never), only(null), closed, true), null)

  const opened = ['2330', '2026-12-01', true]
  assert.deepEqual(summary(await loadRows(source(history), only(file), opened, true)), [
    '21 FinMind',
    '22 FinMind',
    '23 累積',
    '24 累積',
  ])
})

test('FinMind 失敗時改用累積的資料並說明，沒有累積的資料才顯示錯誤', async () => {
  const fail = async () => {
    throw new Error('查詢次數已用完。')
  }
  const request = ['2330', '2026-12-01', true]
  const loaded = await loadRows(source(fail), only(file), request, true)
  assert.equal(loaded.rows.length, 3)
  assert.equal(loaded.notice, '查詢次數已用完。目前只顯示 2026-12-22 起累積的資料。')
  await assert.rejects(loadRows(source(fail), only(null), request, true), /查詢次數已用完/)
})

test('已存檔的歷史資料直接使用，只向 FinMind 查詢之後的新資料', async () => {
  const history = { prices: [['2026-11-30'], ['2026-12-21'], ['2026-12-22'], ['2026-12-23']] }
  const files = { twse: file, history }
  const newer = async (_, startDate) => {
    assert.equal(startDate, '2026-12-23')
    return [{ date: '2026-12-25', from: 'FinMind' }]
  }
  const saved = ['21 存檔', '22 存檔', '23 存檔', '24 累積']
  const opened = ['2330', '2026-12-01', true]
  assert.deepEqual(summary(await loadRows(source(newer), files, opened, true)), [
    ...saved,
    '25 FinMind',
  ])

  const closed = ['2330', '2026-12-01', false]
  assert.deepEqual(summary(await loadRows(source(never), files, closed, true)), saved)

  const fail = async () => {
    throw new Error('查詢次數已用完。')
  }
  const loaded = await loadRows(source(fail), files, opened, true)
  assert.deepEqual(summary(loaded), saved)
  assert.equal(loaded.notice, '查詢次數已用完。目前顯示已存檔的資料，最新到 2026-12-24。')

  // 公開的網站即使拿到存檔也不能顯示
  assert.deepEqual(summary(await loadRows(source(never), files, opened, false)), [
    '22 累積',
    '23 累積',
    '24 累積',
  ])
})

test('累積的資料補齊存檔之後的每個交易日時，不必再查詢', async () => {
  const request = ['2330', '2026-12-01', true]
  const files = { twse: file, history: { prices: [['2026-12-21']] } }
  const daily = (finmind) => ({ ...source(finmind), isDaily: true })
  const days = ['2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']
  const complete = await loadRows(daily(never), files, request, true, days)
  assert.deepEqual(summary(complete), ['21 存檔', '22 累積', '23 累積', '24 累積'])

  let queries = 0
  const count = async () => {
    queries += 1
    return []
  }
  // 少了一天、不知道存檔之後有哪些交易日，或不是每日資料時仍然要查
  await loadRows(daily(count), files, request, true, [...days, '2026-12-28'])
  await loadRows(daily(count), files, request, true, days.slice(2))
  await loadRows(daily(count), files, request, true, [])
  await loadRows(source(count), files, request, true, days)
  assert.equal(queries, 4)
})

test('月份資料從已存檔的最後一個月查起', async () => {
  const revenue = {
    saved: () => [{ month: '2026-10' }, { month: '2026-11' }],
    finmind: async (_, startDate) => {
      assert.equal(startDate, '2026-11-01')
      return [{ month: '2026-12' }]
    },
    periodOf: (row) => row.month,
  }
  const files = { twse: null, history: {} }
  const { rows } = await loadRows(revenue, files, ['2330', '2026-01-01', true], true)
  assert.deepEqual(rows.map(({ month }) => month), ['2026-10', '2026-11', '2026-12'])
})

test('合併後依日期排序，同一天不重複', () => {
  const rows = (...dates) => dates.map((date) => ({ date }))
  assert.deepEqual(
    mergeRows(rows('2026-12-22', '2026-12-24'), rows('2026-12-23', '2026-12-24'), (r) => r.date),
    rows('2026-12-22', '2026-12-23', '2026-12-24'),
  )
})

test('累積的股價沿用相同的漲跌判斷', () => {
  assert.deepEqual(
    toDailyPrices(storedPrices(file)).map(({ date, change, adjusted }) => [date, change, adjusted]),
    [
      ['2026-12-22', 0.5, false],
      ['2026-12-24', null, false],
    ],
  )
})

test('累積的月營收換算成元，並用附帶的去年同月計算年增率', () => {
  const [october, november] = withRevenueGrowth(storedRevenue(file))
  assert.equal(october.growth, null)
  assert.deepEqual(
    [november.revenue, november.previous, november.growth],
    [300_000, 240_000, 25],
  )
})

test('去年同月營收重編過時，年增率以證交所公告的為準', () => {
  const history = [
    { month: '2025-11', revenue: 200_000 },
    { month: '2026-11', revenue: 300_000 },
  ]
  const november = withRevenueGrowth(mergeRows(history, storedRevenue(file), (r) => r.month)).at(-1)
  assert.deepEqual([november.month, november.previous, november.growth], ['2026-11', 240_000, 25])
})

test('累計 EPS 相減得到單季，缺前一季時只保留累計', () => {
  assert.deepEqual(toQuarterlyEps(storedEps(file)), [
    { date: '2026-09-30', eps: null, cumulative: 1.23 },
    { date: '2026-12-31', eps: 0.27, cumulative: 1.5 },
    { date: '2027-03-31', eps: 0.4, cumulative: 0.4 },
    { date: '2027-09-30', eps: null, cumulative: 0.9 },
  ])
})

test('FinMind 有單季時直接採用，還沒有的季度用累計減去前幾季', () => {
  const merge = (history) =>
    toQuarterlyEps(mergeRows(history, storedEps(file), (r) => r.date)).map(({ eps }) => eps)
  const quarter = (date, eps) => ({ date, eps })
  const first = quarter('2026-03-31', 0.3)
  const second = quarter('2026-06-30', 0.4)
  assert.deepEqual(merge([first, second, quarter('2026-09-30', 0.54)]).slice(0, 4), [0.3, 0.4, 0.54, 0.27])
  assert.deepEqual(merge([first, second]).slice(0, 4), [0.3, 0.4, 0.53, 0.27])
  // 第一季不明時，後面的單季不能用猜的
  assert.deepEqual(merge([second]).slice(0, 3), [0.4, null, 0.27])
})

test('資料不夠長時寫出開始日期', () => {
  assert.equal(periodLabel('2025-12-26', '2026-12-24', 12), '近 1 年')
  assert.equal(periodLabel('2023-12-25', '2026-12-24', 36), '近 3 年')
  assert.equal(periodLabel('2026-09-30', '2026-12-24', 3), '近 3 個月')
  assert.equal(periodLabel('2026-12-23', '2026-12-24', 12), '2026-12-23 起')
})
