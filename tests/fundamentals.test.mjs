import assert from 'node:assert/strict'
import { test } from 'node:test'
import { daysBefore } from '../src/lib/dates.ts'
import {
  formatAxisCount,
  formatAxisMoney,
  formatGrowth,
  formatMoney,
  formatMonth,
  formatNetLots,
  formatQuarter,
  formatYearToDate,
} from '../src/lib/format.ts'
import { growthRate, lastYear, summarize, trailingEps } from '../src/lib/fundamentals.ts'
import { netSince } from '../src/lib/institutional.ts'
import { niceTicks } from '../src/lib/ticks.ts'

test('年增率：去年同期不是正數時不計算', () => {
  assert.equal(growthRate(150, 100), 50)
  assert.equal(growthRate(-50, 100), -150)
  assert.equal(growthRate(100, -50), null)
  assert.equal(growthRate(100, 0), null)
  assert.equal(growthRate(100, undefined), null)
  assert.equal(growthRate(null, 100), null)
  assert.equal(lastYear('2026-11'), '2025-11')
  assert.equal(lastYear('2026-09-30'), '2025-09-30')
})

test('近四季 EPS：要有連續四季', () => {
  const quarters = ['2025-09-30', '2025-12-31', '2026-03-31', '2026-06-30', '2026-09-30'].map(
    (date, index) => ({ date, eps: index + 1 }),
  )
  assert.equal(trailingEps(quarters, 4), 14)
  assert.equal(trailingEps(quarters, 3), 10)
  assert.equal(trailingEps(quarters, 2), null)
  assert.equal(trailingEps(quarters.toSpliced(2, 1), 3), null)
  assert.equal(trailingEps(quarters.with(2, { date: '2026-03-31', eps: null }), 4), null)
})

test('近四季 EPS：第四季的累計就是全年', () => {
  const quarters = [
    { date: '2026-09-30', eps: null, cumulative: 3 },
    { date: '2026-12-31', eps: 1.5, cumulative: 4.5 },
  ]
  assert.equal(trailingEps(quarters, 0), null)
  assert.equal(trailingEps(quarters, 1), 4.5)
})

test('區間統計略過沒有數值的日子', () => {
  assert.deepEqual(summarize([3, null, 1, 2]), { min: 1, median: 2, max: 3 })
  assert.deepEqual(summarize([4, 1, 2, 3]), { min: 1, median: 2.5, max: 4 })
  assert.equal(summarize([null]), null)
})

test('買賣超從起始日開始加總', () => {
  const days = [
    { date: '2026-12-17', total: 100 },
    { date: '2026-12-18', total: -30 },
    { date: '2026-12-24', total: 50 },
  ]
  assert.equal(netSince(days, 'total', daysBefore('2026-12-25', 7)), 20)
  assert.equal(daysBefore('2026-01-03', 7), '2025-12-27')
})

test('刻度包住所有數值', () => {
  assert.deepEqual(niceTicks(0, 29.43), [0, 10, 20, 30])
  assert.deepEqual(niceTicks(-0.74, 9.46), [-5, 0, 5, 10])
  for (const [min, max] of [[14.2, 34.87], [-1.36, 0.52], [0, 5.9e11], [12, 12], [0, 0], [-0.03, 0]]) {
    const ticks = niceTicks(min, max)
    assert.ok(ticks[0] <= min && ticks.at(-1) >= max, `${min}–${max}: ${ticks}`)
    assert.ok(ticks.length >= 2 && ticks.length <= 7, `${min}–${max}: ${ticks}`)
  }
})

test('顯示格式', () => {
  assert.equal(formatMoney(561906541000), '5,619.07 億')
  assert.equal(formatMoney(23011000), '2,301 萬')
  assert.equal(formatMoney(-1500000000), '−15 億')
  assert.equal(formatNetLots(3014681), '+3,015')
  assert.equal(formatNetLots(-12480000), '−12,480')
  assert.equal(formatNetLots(-300), '0')
  assert.equal(formatAxisCount(-25000), '−2.5萬')
  // 刻度間隔不到 1 萬時，文字不能重複
  assert.deepEqual([0, 5000, 10_000, 15_000, -2e8].map(formatAxisMoney), ['0', '5,000', '1 萬', '1.5 萬', '−2 億'])
  assert.equal(formatMoney(5000), '5,000')
  assert.equal(formatGrowth(-8.5), '−8.50%')
  assert.equal(formatGrowth(null), '—')
  assert.equal(formatMonth('2026-01'), '2026 年 1 月')
  assert.equal(formatQuarter('2026-09-30'), '2026 Q3')
  assert.equal(formatYearToDate('2026-06-30'), '2026 上半年')
  assert.equal(formatYearToDate('2026-09-30'), '2026 前三季')
})
