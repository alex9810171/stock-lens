import assert from 'node:assert/strict'
import { test } from 'node:test'
import { industryName } from '../src/lib/industries.ts'
import {
  countDirections,
  latestStocks,
  rankStocks,
  sortStocks,
  summarizeIndex,
  toCloses,
} from '../src/lib/marketFile.ts'
import { industriesOf, SECTOR_CODES } from '../src/lib/marketIndexes.ts'
import { describeDay, listUpcoming } from '../src/lib/upcoming.ts'

const kinds = { 1101: 'stock', 2330: 'stock', 2454: 'stock', 9999: 'stock', '0050': 'etf', 5555: 'stock', 6666: 'stock' }
const find = (code) =>
  kinds[code] && {
    code,
    name: code,
    market: 'twse',
    kind: kinds[code],
    ...(kinds[code] === 'stock' && { industry: '水泥' }),
  }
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
const day = latestStocks(quotes, find)
const codes = (id) => rankStocks(day.rows, id).map(({ stock }) => stock.code)

test('漲跌幅排行只看個股，排除成交太少、沒有參考價和不是當天的資料', () => {
  assert.deepEqual(codes('up'), ['1101', '2330'])
  assert.deepEqual(codes('down'), ['2454'])
  assert.equal(day.date, '2026-12-24')
  assert.equal(rankStocks(day.rows, 'up')[0].percent, 10)
})

test('成交排行包含 ETF', () => {
  assert.deepEqual(codes('amount').slice(0, 2), ['2330', '0050'])
  assert.deepEqual(codes('volume').slice(0, 2), ['0050', '2330'])
})

test('類股的個股全部列出，不計漲跌的排最後', () => {
  const order = (id) => sortStocks(day.rows, id).map(({ stock }) => stock.code)
  // 漲幅相同時，成交金額大的在前面
  assert.deepEqual(order('up'), ['0050', '1101', '9999', '2330', '2454', '6666'])
  assert.deepEqual(order('down'), ['2454', '2330', '0050', '1101', '9999', '6666'])
})

test('漲跌家數只算普通股，除權息日另外計算', () => {
  // ETN 和特別股沒有產業，存託憑證有自己的分類
  const other = (code, industry) => ({
    ...day.rows[0],
    stock: { code, name: code, market: 'twse', kind: 'stock', industry },
  })
  const rows = [...day.rows, other('020034', undefined), other('9103', '存託憑證')]
  assert.deepEqual(countDirections(rows), { up: 3, flat: 0, down: 1, unknown: 1 })
  assert.deepEqual(rankStocks(rows, 'up').map(({ stock }) => stock.code), ['1101', '2330'])
})

test('類股對應的產業都是網站使用的名稱', () => {
  const known = new Set(Array.from({ length: 100 }, (_, id) => industryName(String(id).padStart(2, '0'))))
  for (const sector of [...Object.keys(SECTOR_CODES), '綠能環保', '數位雲端', '運動休閒', '居家生活']) {
    for (const name of industriesOf(sector)) assert.ok(known.has(name), `${sector} → ${name}`)
  }
  assert.equal(industriesOf('電子工業').length, 8)
})

test('即將除權息只列今天以後，並計算現金占股價的比例', () => {
  const item = { name: '', kind: '息', cash: 1, stock: null, rights: null }
  const rows = listUpcoming(
    [
      { ...item, code: '1101', date: '2026-12-24' },
      { ...item, code: '1101', date: '2026-12-25' },
      { ...item, code: '2454', date: '2027-01-02', cash: null },
      { ...item, code: '7777', date: '2027-01-02' },
      { ...item, code: '3333', date: '2027-01-02' },
    ],
    quotes,
    (code) => (code === '3333' ? { code, name: code, market: 'tpex', kind: 'stock' } : find(code)),
    '2026-12-25',
  )
  assert.deepEqual(
    rows.map(({ code, days, close, rate }) => [code, days, close, rate && Number(rate.toFixed(3))]),
    [
      ['1101', 0, 22, 4.545],
      ['2454', 8, 90, null],
      ['3333', 8, null, null],
    ],
  )
  assert.equal(describeDay('2026-12-25'), '12/25（五）')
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
