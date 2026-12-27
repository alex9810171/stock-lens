import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseStockList, toIsoDate } from '../scripts/parse-twse.ts'
import { toText } from '../scripts/store.ts'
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

test('民國年和西元年都轉成相同格式', () => {
  assert.equal(toIsoDate('1151223'), '2026-12-23')
  assert.equal(toIsoDate('990104'), '2010-01-04')
  assert.equal(toIsoDate('20261224'), '2026-12-24')
  assert.throws(() => toIsoDate('2026-12-23'))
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

test('資料檔一筆一行，內容和 JSON.stringify 相同', () => {
  const list = { date: '2026-12-23', twse: [['1101', '台泥', '01'], ['0050', '元大台灣50']], tpex: [] }
  assert.deepEqual(toText(list).split('\n'), [
    '{',
    '"date":"2026-12-23",',
    '"twse":[',
    '["1101","台泥","01"],',
    '["0050","元大台灣50"]',
    '],',
    '"tpex":[]',
    '}',
    '',
  ])
  assert.equal(toText({ 1101: ['a', 1], 2330: ['b', null] }), '{\n"1101":["a",1],\n"2330":["b",null]\n}\n')

  const values = [
    list,
    {},
    [],
    { sent: [1, 2], blockedUntil: 0 },
    { a: undefined, b: { c: [{ d: [1, { e: '換行\n和"引號"' }] }, undefined, null] } },
    { rows: [[1, undefined, NaN]], 'key "x"': { y: {} } },
  ]
  for (const value of values) {
    assert.equal(JSON.stringify(JSON.parse(toText(value))), JSON.stringify(value))
  }
})
