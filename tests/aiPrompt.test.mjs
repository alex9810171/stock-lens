import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildFollowUp, buildPrompt } from '../src/lib/aiPrompt.ts'
import { monthsBefore } from '../src/lib/dates.ts'
import { adjustmentDates, performanceSince } from '../src/lib/prices.ts'

const stock = { code: '2330', name: '台積電' }
const price = (date, close, change, adjusted = false) => ({
  date,
  open: close,
  high: close + 1,
  low: close - 1,
  close,
  volume: 5_000_000,
  change,
  adjusted,
})
const prices = [
  price('2025-12-23', 80, 1),
  price('2026-11-24', 100, 1),
  price('2026-12-23', 120, null, true),
  price('2026-12-24', 110, -10),
]
const data = {
  prices,
  valuations: [
    { date: '2026-12-23', per: 20, pbr: 2, dividendYield: 1.5 },
    { date: '2026-12-24', per: null, pbr: 2, dividendYield: 1.5 },
  ],
  revenue: [
    { month: '2025-11', revenue: 2e8 },
    { month: '2026-11', revenue: 3e8 },
  ],
  eps: [
    { date: '2025-09-30', eps: 1 },
    { date: '2026-09-30', eps: -0.5 },
  ],
  institutional: [{ date: '2026-12-24', foreign: -5000, trust: 2000, dealer: 0, total: -3000 }],
}

test('期間漲跌幅以起點當天或之前最近的收盤價計算', () => {
  assert.equal(performanceSince(prices, monthsBefore('2026-12-24', 1)).toFixed(2), '10.00')
  assert.equal(performanceSince(prices, monthsBefore('2026-12-24', 12)).toFixed(2), '37.50')
  assert.equal(performanceSince(prices, '2025-01-01'), null)
  assert.deepEqual(adjustmentDates(prices, '2026-01-01'), ['2026-12-23'])
  assert.deepEqual(adjustmentDates(prices, '2026-12-24'), [])
})

test('AI 文字包含算好的數字、日期和限制', () => {
  const text = buildPrompt(stock, data, '2026-12-25', '營收成長是在加速嗎？')
  for (const expected of [
    '「台積電（2330）」',
    '問題：營收成長是在加速嗎？',
    '不要提供買賣建議',
    '內容不構成投資建議',
    '收盤價：110.00 元，▼ -10.00（-8.33%）',
    '近 1 個月 +10.00%',
    '近 6 個月 +37.50%',
    '日期：2026-12-23。跨越這些日期',
    '| 2026-12-23 | 120.00 | 121.00 | 119.00 | 120.00 | 不計（除權息） | 5,000 張 |',
    '本益比：目前沒有',
    '| 2026-11 | 3 億 | 2 億 | +50.00% |',
    '| 2026 Q3 | -0.50 | -150.00% | — |',
    '| 近 1 週（2026-12-19 起） | -3 | -5 | +2 | 0 |',
  ]) {
    assert.ok(text.includes(expected), `缺少：${expected}\n\n${text}`)
  }
  assert.doesNotMatch(text, /−|undefined|NaN|null/)
})

test('EPS 只有累計時，標明不是單季', () => {
  const eps = [{ date: '2026-09-30', eps: null, cumulative: 78.75 }]
  const text = buildPrompt(stock, { ...data, eps }, '2026-12-25', '近況')
  assert.match(text, /\| 季度 \| 單季 EPS \| 年增率 \| 近四季合計 \| 當年累計 \|/)
  assert.match(text, /\| 2026 Q3 \| — \| — \| — \| 78\.75 \|/)
  assert.match(text, /不是單季/)
  assert.doesNotMatch(text, /undefined|NaN|null/)
  // 每一季都有單季時，不需要列出累計
  assert.doesNotMatch(buildPrompt(stock, data, '2026-12-25', '近況'), /當年累計/)
})

test('區分載入失敗和沒有這項資料', () => {
  const text = buildPrompt(stock, { ...data, revenue: null, eps: [] }, '2026-12-25', '近況')
  assert.match(text, /## 月營收\n\n這項資料載入失敗/)
  assert.match(text, /## EPS（每股盈餘）\n\n這檔股票目前沒有這項資料/)
})

test('追問只包含問題，不重複附上數據', () => {
  const text = buildFollowUp(stock, '那 EPS 呢？')
  assert.match(text, /台積電（2330）[\s\S]*那 EPS 呢？/)
  assert.doesNotMatch(text, /## /)
})
