import assert from 'node:assert/strict'
import { test } from 'node:test'
import { monthsBefore, todayInTaipei } from '../src/lib/dates.ts'
import { changePercent, movingAverage } from '../src/lib/prices.ts'

test('均線在天數不足時是 null，之後是最近 N 日的平均', () => {
  assert.deepEqual(movingAverage([1, 2, 3, 4, 8], 3), [null, null, 2, 3, 5])
  assert.deepEqual(movingAverage([1, 2], 3), [null, null])
})

test('漲跌幅以參考價計算，沒有參考價時不計算', () => {
  assert.equal(changePercent({ close: 47.57, change: 0.41 }).toFixed(2), '0.87')
  assert.equal(changePercent({ close: 90, change: -10 }), -10)
  assert.equal(changePercent({ close: 2110, change: null }), null)
})

test('往前推月份時處理月底和跨年', () => {
  assert.equal(monthsBefore('2026-12-24', 6), '2026-06-24')
  assert.equal(monthsBefore('2026-05-31', 3), '2026-02-28')
  assert.equal(monthsBefore('2026-01-15', 40), '2022-09-15')
})

test('日期以台灣時間為準', () => {
  assert.equal(todayInTaipei(new Date('2026-12-24T17:00:00Z')), '2026-12-25')
})
