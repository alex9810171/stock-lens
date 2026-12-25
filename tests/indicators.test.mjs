import assert from 'node:assert/strict'
import { test } from 'node:test'
import { barIndexOf, toBars } from '../src/lib/bars.ts'
import { bollinger, macd, rsi, stochastic } from '../src/lib/indicators.ts'

const near = (actual, expected, digits = 2) =>
  assert.equal(actual.toFixed(digits), expected.toFixed(digits))
const day = (date, open, high, low, close, volume = 1) => ({ date, open, high, low, close, volume })

test('週 K 以週一開始，跨年的同一週合併；月 K 依月份', () => {
  const prices = [
    day('2026-12-28', 10, 12, 9, 11, 1),
    day('2026-12-31', 11, 15, 11, 14, 2),
    // 2027-01-01 是同一週的週五
    day('2027-01-01', 14, 14, 8, 9, 3),
    day('2027-01-04', 9, 10, 9, 10, 4),
  ]
  assert.deepEqual(toBars(prices, 'week'), [
    { date: '2027-01-01', from: '2026-12-28', open: 10, high: 15, low: 8, close: 9, volume: 6 },
    { date: '2027-01-04', from: '2027-01-04', open: 9, high: 10, low: 9, close: 10, volume: 4 },
  ])
  assert.deepEqual(toBars(prices, 'month').map(({ close, volume }) => [close, volume]), [
    [14, 3],
    [10, 7],
  ])
  const weeks = toBars(prices, 'week')
  assert.equal(barIndexOf(weeks, '2026-12-30'), 0)
  assert.equal(barIndexOf(weeks, '2027-01-04'), 1)
  assert.equal(barIndexOf(weeks, '2026-12-01'), -1)
})

test('KD 從 50 開始平滑，天數不足時沒有數值', () => {
  const bars = Array.from({ length: 10 }, (_, index) => day('', 0, index + 1, index, index + 1))
  const { k, d } = stochastic(bars)
  assert.deepEqual(k.slice(0, 8), Array(8).fill(null))
  // 收在最高點，RSV 是 100：K = 50 × 2/3 + 100/3
  near(k[8], 66.67)
  near(d[8], 55.56)
  near(k[9], 77.78)
  near(d[9], 62.96)
})

test('RSI 用 Wilder 平滑', () => {
  assert.equal(rsi([1, 2, 3, 4], 3).at(-1), 100)
  assert.equal(rsi([5, 5, 5, 5], 3).at(-1), 50)
  // 前 3 天漲 2、跌 1、漲 1：平均漲 1、平均跌 1/3，下一天跌 1
  const values = rsi([10, 12, 11, 12, 11], 3)
  assert.deepEqual(values.slice(0, 3), [null, null, null])
  near(values[3], 75)
  near(values[4], (2 / 3 / (2 / 3 + 5 / 9)) * 100)
})

test('MACD 的柱狀圖是 DIF 減訊號線，股價不變時都是 0', () => {
  const flat = macd(Array(40).fill(10))
  assert.equal(flat.histogram.at(-1), 0)
  assert.equal(flat.dif[24], null)
  assert.equal(flat.dif[25], 0)
  assert.equal(flat.signal[32], null)
  const rising = macd(Array.from({ length: 60 }, (_, index) => 100 + index))
  assert.ok(rising.dif.at(-1) > 0)
  near(rising.histogram.at(-1), rising.dif.at(-1) - rising.signal.at(-1), 6)
})

test('布林通道是均線加減兩個標準差', () => {
  const { middle, upper, lower } = bollinger([2, 4, 4, 4, 5, 5, 7, 9], 8)
  assert.equal(middle[6], null)
  assert.deepEqual([middle[7], upper[7], lower[7]], [5, 9, 1])
})
