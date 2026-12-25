import assert from 'node:assert/strict'
import { test } from 'node:test'
import { usIndustryName } from '../src/lib/industries.ts'
import { contributions, groupHoldings } from '../src/lib/portfolioAnalysis.ts'

const stocks = {
  2330: { market: 'twse', kind: 'stock', industry: '半導體' },
  NVDA: { market: 'us', kind: 'stock', industry: '半導體' },
  '0050': { market: 'twse', kind: 'etf' },
  5274: { market: 'tpex', kind: 'stock' },
}
const stockOf = (code) => ({ code, name: code, ...stocks[code] })
const holding = (code, valueTwd, unrealizedTwd = 0) => ({
  code,
  valueTwd,
  unrealizedTwd,
  currency: code === 'NVDA' ? 'USD' : 'TWD',
})
const holdings = [holding('2330', 400, 100), holding('NVDA', 300, -50), holding('0050', 200, 20), holding('5274', 100)]
const summary = (by) => groupHoldings(holdings, stockOf, by).map(({ name, percent }) => [name, percent])

test('依產業、市場和幣別看占比，ETF 單獨一類', () => {
  assert.deepEqual(summary('industry'), [['半導體', 70], ['ETF', 20], ['沒有分類', 10]])
  assert.deepEqual(summary('market'), [['上市', 60], ['美股', 30], ['上櫃', 10]])
  assert.deepEqual(summary('currency'), [['新台幣', 70], ['美元', 30]])
  assert.deepEqual(groupHoldings(holdings, stockOf, 'industry')[0].codes, ['2330', 'NVDA'])
  assert.deepEqual(groupHoldings([], stockOf, 'market'), [])
})

test('損益貢獻包含已實現、股利和已經賣完的股票', () => {
  const position = (code, realizedTwd, dividendsTwd) => ({ code, realizedTwd, dividendsTwd })
  const positions = [position('2330', 10, 5), position('NVDA', 0, 0), position('2317', 60, 0)]
  const rows = contributions(positions, holdings)
  assert.deepEqual(rows.map(({ code, total }) => [code, total]), [['2330', 115], ['2317', 60], ['NVDA', -50]])
  // 有賺有賠時，占比會超過 100% 或變成負數，不顯示
  assert.equal(rows[0].percent, null)
  const gains = contributions(positions.slice(0, 1).concat(positions[2]), holdings)
  assert.equal(gains[0].percent.toFixed(2), '65.71')
})

test('美股產業合併成大類', () => {
  const cases = {
    Semiconductors: '半導體',
    'Computer Software: Prepackaged Software': '軟體與網路服務',
    'Computer Manufacturing': '電腦及週邊設備',
    'Major Banks': '金融保險',
    'Real Estate Investment Trusts': '不動產',
    'Biotechnology: Pharmaceutical Preparations': '生技醫療',
    'Auto Manufacturing': '汽車',
    'Integrated oil Companies': '能源',
    'Beverages (Production/Distribution)': '零售與消費品',
    'Natural Gas Distribution': '能源',
    Aerospace: '航太國防',
    'Something New': '其他',
  }
  for (const [subsector, name] of Object.entries(cases)) assert.equal(usIndustryName(subsector), name, subsector)
})
