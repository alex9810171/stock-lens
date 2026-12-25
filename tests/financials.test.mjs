import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  parseBalanceSheets,
  parseDividends,
  parseMargin,
  parseSplits,
  parseStatements,
} from '../src/lib/finmind.ts'
import { shortRatio } from '../src/lib/margin.ts'
import { toFinancials } from '../src/lib/statements.ts'
import { buildBand } from '../src/lib/valuationBand.ts'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`)
const ENDS = ['03-31', '06-30', '09-30', '12-31']
const quarter = (index) => `${2025 + Math.floor(index / 4)}-${ENDS[index % 4]}`
const income = (index, own, extra = {}) => ({
  date: quarter(index),
  revenue: 1000,
  grossProfit: 500,
  operatingIncome: 400,
  preTaxIncome: 390,
  netIncome: 320,
  parentIncome: own,
  ...extra,
})

test('ROE 用近四季淨利除以平均權益，季度不足時不計算', () => {
  const rows = [0, 1, 2, 3, 4].map((index) => income(index, 100 + index * 10))
  const sheets = [
    { date: quarter(0), assets: 5000, liabilities: 3000, equity: 1800 },
    { date: quarter(4), assets: 6000, liabilities: 3300, equity: 2600 },
  ]
  const result = toFinancials(rows, sheets)
  // 近四季 110 + 120 + 130 + 140 = 500，平均權益 2,200
  near(result[4].roe, (500 / 2200) * 100)
  assert.equal(result[3].roe, null)
  near(result[4].grossMargin, 50)
  near(result[4].netMargin, 14)
  near(result[4].debtRatio, 55)
  assert.equal(result[1].assets, null)
  // 中間缺一季時，近四季不連續
  assert.equal(toFinancials(rows.filter((_, index) => index !== 2), sheets).at(-1).roe, null)
})

test('金融業沒有毛利時是空的，沒有揭露母公司淨利時用稅後淨利', () => {
  const [row] = toFinancials([income(0, null, { grossProfit: null, operatingIncome: null })], [])
  assert.deepEqual([row.grossMargin, row.operatingMargin, row.roe], [null, null, null])
  near(row.netMargin, 32)
})

test('上市和上櫃的除權息寫法不同，統一成相同的種類', () => {
  const row = (date, kind) => ({
    date,
    before_price: 100,
    after_price: 95,
    stock_and_cache_dividend: 5,
    stock_or_cache_dividend: kind,
  })
  const kinds = ['息', '權', '權息', '除息', '除權', '除權息', '息權']
  const rows = kinds.map((kind, index) => row(`2026-01-0${index + 1}`, kind))
  assert.deepEqual(parseDividends(rows).map(({ kind }) => kind), ['息', '權', '權息', '息', '權', '權息', '權息'])
})

test('讀取損益表、資產負債表、融資融券和分割紀錄', () => {
  const row = (type, value, date = '2026-09-30') => ({ date, type, value })
  const [statement] = parseStatements([row('EPS', 5), row('Revenue', 10), row('GrossProfit', 4)])
  assert.deepEqual([statement.revenue, statement.grossProfit, statement.netIncome], [10, 4, null])
  assert.deepEqual(
    parseBalanceSheets([row('TotalAssets', 9), row('Liabilities', 5), row('Equity', 4), row('TotalAssets', 8, '2026-06-30')]),
    [
      { date: '2026-06-30', assets: 8, liabilities: null, equity: null },
      { date: '2026-09-30', assets: 9, liabilities: 5, equity: 4 },
    ],
  )
  const [day] = parseMargin([
    {
      date: '2026-12-24',
      MarginPurchaseTodayBalance: 200,
      MarginPurchaseYesterdayBalance: 210,
      ShortSaleTodayBalance: 10,
      ShortSaleYesterdayBalance: 4,
    },
  ])
  assert.deepEqual([day.marginChange, day.shortChange, shortRatio(day)], [-10, 6, 5])
  assert.equal(shortRatio({ ...day, margin: 0 }), null)
  const split = (code, date) => ({ stock_id: code, date, before_price: 100, after_price: 25 })
  assert.deepEqual(parseSplits([split('0050', '2025-06-18'), split('2330', '2025-01-01')], '0050'), [
    { date: '2025-06-18', before: 100, after: 25 },
  ])
})

test('河流圖的每條線是固定本益比乘上當時的每股盈餘', () => {
  const days = Array.from({ length: 101 }, (_, index) => `2026-${String(1 + Math.floor(index / 28)).padStart(2, '0')}-${String(1 + (index % 28)).padStart(2, '0')}`)
  const prices = days.map((date, index) => ({ date, close: 100 + index }))
  // 每股盈餘固定是 10，本益比從 10 到 20
  const valuations = days.map((date, index) => ({ date, per: 10 + index / 10, pbr: 1, dividendYield: 0 }))
  const band = buildBand(valuations, prices)
  assert.equal(band.bands.length, 5)
  near(band.bands[0].per, 10.2)
  near(band.bands[4].per, 19.8)
  near(band.bands[2].values[0], 150)
  near(band.bands[2].values[100], 150)
  // 虧損的日子留空，資料太少時不畫
  const loss = valuations.map((row, index) => (index === 5 ? { ...row, per: null } : row))
  assert.equal(buildBand(loss, prices).bands[0].values[5], null)
  assert.equal(buildBand(valuations.slice(0, 30), prices), null)
})
