import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rankStocks, summarizeIndex, toCloses } from '../src/lib/marketFile.ts'

const kinds = { 1101: 'stock', 2330: 'stock', 2454: 'stock', 9999: 'stock', '0050': 'etf', 5555: 'stock', 6666: 'stock' }
const find = (code) => kinds[code] && { code, name: code, market: 'twse', kind: kinds[code] }
const quotes = {
  1101: ['2026-12-24', 22, 2, 1_000_000, 22_000_000],
  2330: ['2026-12-24', 2120, 55, 14_000_000, 30_000_000_000],
  2454: ['2026-12-24', 90, -10, 2_000_000, 180_000_000],
  '0050': ['2026-12-24', 88, 8, 75_000_000, 6_000_000_000],
  // 成交金額太小、前一天的資料、除權息日、不在清單裡
  9999: ['2026-12-24', 11, 1, 1000, 11_000],
  5555: ['2026-12-23', 110, 10, 1_000_000, 110_000_000],
  6666: ['2026-12-24', 50, null, 1_000_000, 50_000_000],
  7777: ['2026-12-24', 110, 10, 1_000_000, 110_000_000],
}
const codes = (id, limit) => rankStocks(quotes, find, id, limit).rows.map(({ stock }) => stock.code)

test('漲跌幅排行只看個股，排除成交太少、沒有參考價和不是當天的資料', () => {
  assert.deepEqual(codes('up'), ['1101', '2330'])
  assert.deepEqual(codes('down'), ['2454'])
  assert.equal(rankStocks(quotes, find, 'up').date, '2026-12-24')
  assert.equal(rankStocks(quotes, find, 'up').rows[0].percent, 10)
})

test('成交排行包含 ETF', () => {
  assert.deepEqual(codes('amount', 2), ['2330', '0050'])
  assert.deepEqual(codes('volume', 2), ['0050', '2330'])
})

test('指數用前一天收盤計算漲跌，只有一天時不顯示', () => {
  const rows = toCloses([
    ['2026-12-23', 1, 1, 1, 37271.13],
    ['2026-12-24', 1, 1, 1, 38040.02],
  ])
  const summary = summarizeIndex(rows)
  assert.equal(summary.change.toFixed(2), '768.89')
  assert.equal(summary.percent.toFixed(2), '2.06')
  assert.equal(summarizeIndex(rows.slice(1)).change, null)
  assert.equal(summarizeIndex([]), null)
})
