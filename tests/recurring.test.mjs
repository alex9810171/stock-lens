import assert from 'node:assert/strict'
import { test } from 'node:test'
import { monthlyDates, simulate } from '../src/lib/recurring.ts'

const near = (actual, expected, digits = 6) =>
  assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} ≠ ${expected}`)
const price = (date, close, adjClose = close, splitClose = close) => ({
  date, open: close, high: close, low: close, close, volume: 1, change: 0, adjusted: false, adjClose, splitClose,
})

test('每月同一天投入，沒有那一天時用當月最後一天', () => {
  assert.deepEqual(monthlyDates('2026-01-31', '2026-04-30'), [
    '2026-01-31',
    '2026-02-28',
    '2026-03-31',
    '2026-04-30',
  ])
  assert.deepEqual(monthlyDates('2026-11-15', '2027-01-14'), ['2026-11-15', '2026-12-15'])
})

test('定期定額：低點買到比較多股，和一次投入分開計算', () => {
  const prices = [
    price('2026-01-05', 100),
    price('2026-02-05', 50),
    // 3 月 5 日休市，順延到下一個交易日
    price('2026-03-06', 100),
    price('2026-03-31', 120),
  ]
  const result = simulate({ monthly: 1000, start: '2026-01-05', items: [{ code: 'A', weight: 1, prices }] })
  assert.equal(result.count, 3)
  assert.equal(result.invested, 3000)
  // 10 + 20 + 10 = 40 股，40 × 120
  near(result.value, 4800)
  // 一次投入 3000 元買 30 股
  near(result.lumpSum.value, 3600)
  assert.deepEqual(result.points.map(({ invested, value }) => [invested, value]), [
    [1000, 1000],
    [2000, 1500],
    [3000, 4000],
    [3000, 4800],
  ])
})

test('配息買回同一檔，並列出只看股價時的市值', () => {
  // 2 月除息 5 元，之前的還原價乘上 0.95
  const prices = [price('2026-01-05', 100, 95), price('2026-02-05', 95), price('2026-02-27', 95)]
  const result = simulate({ monthly: 950, start: '2026-01-05', items: [{ code: 'A', weight: 1, prices }] })
  // 第一次買 9.5 股，配息 47.5 元買回 0.5 股；第二次買 10 股
  near(result.value, 20 * 95)
  near(result.valueWithoutDividends, 19.5 * 95)
})

test('投資組合依比例分配，美股用投入當天的匯率', () => {
  const tw = [price('2026-01-05', 100), price('2026-01-30', 110)]
  const us = [price('2026-01-05', 10), price('2026-01-30', 10)]
  const rates = [{ date: '2026-01-02', rate: 30 }, { date: '2026-01-30', rate: 33 }]
  const result = simulate({
    monthly: 10_000,
    start: '2026-01-05',
    items: [
      { code: '2330', weight: 0.4, prices: tw },
      { code: 'AAPL', weight: 0.6, prices: us, rates },
    ],
  })
  // 4,000 元漲 10%，6,000 元只有匯率漲 10%
  near(result.value, 11_000)
})

test('開始日期比上市或還原價紀錄更早時不計算', () => {
  const prices = [price('2026-01-05', 100, undefined), price('2026-02-05', 100)]
  prices[0].adjClose = undefined
  const items = [{ code: 'A', weight: 1, prices }]
  assert.equal(simulate({ monthly: 1000, start: '2026-01-05', items }), null)
  assert.equal(simulate({ monthly: 1000, start: '2025-01-05', items }), null)
  assert.equal(simulate({ monthly: 0, start: '2026-02-05', items }), null)
  assert.ok(simulate({ monthly: 1000, start: '2026-02-05', items }))
})
