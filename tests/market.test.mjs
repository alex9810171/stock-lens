import assert from 'node:assert/strict'
import { test } from 'node:test'
import { periodLabel } from '../src/lib/dates.ts'
import { withRevenueGrowth } from '../src/lib/fundamentals.ts'
import { loadRows, mergeRows } from '../src/lib/market.ts'
import { toDailyPrices } from '../src/lib/prices.ts'
import { viewsFor } from '../src/lib/route.ts'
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
  finmind,
  periodOf: (row) => row.date,
})
const history = async () => [
  { date: '2026-12-21', from: 'FinMind' },
  { date: '2026-12-22', from: 'FinMind' },
]
const never = () => assert.fail('不應該查詢 FinMind')
const summary = (loaded) => loaded.rows.map(({ date, from }) => `${date.slice(8)} ${from}`)

test('公開的網站只使用累積的資料', async () => {
  const request = ['2330', '2026-12-23', true]
  const loaded = await loadRows(source(never), file, request, false)
  assert.deepEqual(summary(loaded), ['23 累積', '24 累積'])
  assert.deepEqual(await loadRows(source(never), null, request, false), { rows: [] })
  assert.ok(!viewsFor(false).some(({ id }) => id === 'institutional'))
  assert.ok(viewsFor(true).some(({ id }) => id === 'institutional'))
})

test('本機點開該功能後，才用 FinMind 補上歷史資料', async () => {
  const closed = ['2330', '2026-12-01', false]
  assert.deepEqual(summary(await loadRows(source(never), file, closed, true)), [
    '22 累積',
    '23 累積',
    '24 累積',
  ])
  assert.equal(await loadRows(source(never), null, closed, true), null)

  const opened = ['2330', '2026-12-01', true]
  assert.deepEqual(summary(await loadRows(source(history), file, opened, true)), [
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
  const loaded = await loadRows(source(fail), file, request, true)
  assert.equal(loaded.rows.length, 3)
  assert.equal(loaded.notice, '查詢次數已用完。目前只顯示 2026-12-22 起累積的資料。')
  await assert.rejects(loadRows(source(fail), null, request, true), /查詢次數已用完/)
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

test('累計 EPS 相減得到單季，缺前一季時略過', () => {
  assert.deepEqual(storedEps(file), [
    { date: '2026-12-31', eps: 0.27 },
    { date: '2027-03-31', eps: 0.4 },
  ])
})

test('資料不夠長時寫出開始日期', () => {
  assert.equal(periodLabel('2025-12-26', '2026-12-24', 12), '近 1 年')
  assert.equal(periodLabel('2023-12-25', '2026-12-24', 36), '近 3 年')
  assert.equal(periodLabel('2026-09-30', '2026-12-24', 3), '近 3 個月')
  assert.equal(periodLabel('2026-12-23', '2026-12-24', 12), '2026-12-23 起')
})
