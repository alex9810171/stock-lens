import assert from 'node:assert/strict'
import { test } from 'node:test'
import { monthsBefore, todayInTaipei } from '../src/lib/dates.ts'
import { changePercent, markEmerging, movingAverage } from '../src/lib/prices.ts'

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

test('興櫃期間沒有開盤價，零星的錯誤不影響整段歷史', () => {
  const day = (index, open) => ({
    date: `2026-01-${String(index + 1).padStart(2, '0')}`,
    open,
    high: 11,
    low: 9,
    close: 10,
    volume: 1,
    change: 0,
    adjusted: false,
  })
  // 前 6 天是興櫃，其中第 2 天的均價剛好落在高低價之間
  const opens = [12, 10, 12, 8, 12, 8, 10.5, 9.5]
  const marked = markEmerging(opens.map((open, index) => day(index, open)))
  assert.deepEqual(marked.map(({ isEmerging }) => isEmerging === true), [
    true, true, true, true, true, true, false, false,
  ])
  assert.deepEqual([marked[0].open, marked[6].open], [10, 10.5])
  const few = [12, 12, 10, 10].map((open, index) => day(index, open))
  assert.equal(markEmerging(few), few)
})
