import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildScreener } from '../scripts/build-stock-files.ts'
import { NO_FILTERS, screen, sortBy, toScreened } from '../src/lib/screener.ts'

const file = (parts) => ({ prices: [], valuations: [], revenue: [], eps: [], ...parts })
const stocks = new Map([
  ['2330', file({
    valuations: [['2026-12-23', 21, 7.6, 1.1], ['2026-12-24', 21.58, 7.86, 1.04]],
    revenue: [['2026-10', 100, null], ['2026-11', 150, 100]],
    eps: [['2026Q2', 50], ['2026Q3', 78.75]],
  })],
  // 虧損沒有本益比，去年同月是 0 時不計算年增率
  ['6000', file({ valuations: [['2026-12-24', null, 2, 0]], revenue: [['2026-11', 5, 0]], eps: [['2026Q3', -1]] })],
  // 還停在上一季、昨天的資料
  ['7000', file({ valuations: [['2026-12-23', 10, 1, 5]], revenue: [['2026-11', 90, 100]], eps: [['2026Q2', 3]] })],
  // 提早公布下個月的營收
  ['8000', file({ revenue: [['2026-12', 9, 3]] })],
  ['0050', file({})],
])
const kinds = { 2330: ['twse', '半導體'], 6000: ['tpex', '半導體'], 7000: ['twse', '食品'], 8000: ['twse', '食品'] }
const find = (code) => kinds[code] && { code, name: code, market: kinds[code][0], kind: 'stock', industry: kinds[code][1] }

test('只採用同一天、同一個月和同一季的資料', () => {
  const built = buildScreener(stocks)
  assert.deepEqual([built.date, built.month, built.quarter], ['2026-12-24', '2026-11', '2026Q3'])
  assert.deepEqual(built.rows, {
    2330: [21.58, 7.86, 1.04, 50, 78.75],
    6000: [null, 2, 0, null, -1],
    7000: [null, null, null, -10, null],
  })
})

test('沒有數值的股票不符合該項條件，沒有設定條件時全部列出', () => {
  const all = toScreened(buildScreener(stocks), find)
  const codes = (filters) => screen(all, { ...NO_FILTERS, ...filters }).map(({ stock }) => stock.code)
  const range = (id, min, max) => ({ ranges: { ...NO_FILTERS.ranges, [id]: { min, max } } })
  assert.deepEqual(codes({}), ['2330', '6000', '7000'])
  assert.deepEqual(codes(range('per', null, 30)), ['2330'])
  assert.deepEqual(codes(range('growth', -10, 0)), ['7000'])
  assert.deepEqual(codes({ industry: '半導體', market: 'tpex' }), ['6000'])
  assert.deepEqual(sortBy(all, 'per', false).map(({ stock }) => stock.code), ['2330', '6000', '7000'])
  assert.deepEqual(sortBy(all, 'eps', false).map(({ stock }) => stock.code), ['6000', '2330', '7000'])
})
