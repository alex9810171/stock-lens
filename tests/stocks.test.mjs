import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseStockList, rocToIso } from '../scripts/parse-twse.mjs'
import { searchStocks } from '../src/lib/stocks.ts'

const stocks = [
  { code: '1101', name: '台泥' },
  { code: '2330', name: '台積電' },
  { code: '2331', name: '精英' },
  { code: '3711', name: '日月光投控' },
  { code: '00400A', name: '主動國泰動能高息' },
]
const codes = (query, limit) => searchStocks(stocks, query, limit).map((stock) => stock.code)

test('可用代號、名稱或名稱的一部分搜尋', () => {
  assert.deepEqual(codes('233'), ['2330', '2331'])
  assert.deepEqual(codes('台積電'), ['2330'])
  assert.deepEqual(codes('月光'), ['3711'])
  assert.deepEqual(codes('00400a'), ['00400A'])
})

test('臺和台視為相同，空白不搜尋', () => {
  assert.deepEqual(codes('臺泥'), ['1101'])
  assert.deepEqual(codes('  '), [])
  assert.deepEqual(codes('台', 1), ['1101'])
})

test('民國年轉西元', () => {
  assert.equal(rocToIso('1151223'), '2026-12-23')
  assert.equal(rocToIso('990104'), '2010-01-04')
  assert.throws(() => rocToIso('2026-12-23'))
})

test('證交所清單依代號排序，空資料視為錯誤', () => {
  const rows = [
    { Date: '1151223', Code: '2330', Name: '台積電 ' },
    { Date: '1151223', Code: '1101', Name: '台泥' },
  ]
  assert.deepEqual(parseStockList(rows), {
    date: '2026-12-23',
    stocks: [
      ['1101', '台泥'],
      ['2330', '台積電'],
    ],
  })
  assert.throws(() => parseStockList([]))
})
