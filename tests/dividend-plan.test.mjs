import assert from 'node:assert/strict'
import { test } from 'node:test'
import { estimateAnnual, upcomingFor } from '../src/lib/dividendPlan.ts'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`)
const price = (date, close, splitClose = close) => ({ date, close, splitClose })
const cash = (date, value, kind = '息') => ({ date, kind, before: 100, after: 100 - value, value })

test('全年股利用近一年配息乘上目前股數，分割前的配息換算成現在的股數', () => {
  const estimate = estimateAnnual({
    code: '0050',
    shares: 4000,
    costTwd: 200_000,
    rate: 1,
    // 2 月是分割前，1 股變 4 股
    prices: [price('2026-02-03', 200, 50), price('2026-08-03', 60), price('2026-12-24', 80)],
    dividends: [
      cash('2025-12-01', 9),
      cash('2026-02-03', 4),
      cash('2026-08-03', 0.6),
      // 配股不是現金
      cash('2026-08-03', 5, '權'),
    ],
  })
  near(estimate.perShare, 1.6)
  assert.equal(estimate.count, 2)
  near(estimate.amount, 6400)
  near(estimate.yield, 2)
  near(estimate.yieldOnCost, 3.2)
  near(estimate.months[1], 4000)
  near(estimate.months[7], 2400)
})

test('美股換算成台幣，自選股沒有持股時只看每股', () => {
  const source = { code: 'AAPL', shares: 10, costTwd: 0, rate: 33, prices: [price('2026-12-24', 100)], dividends: [cash('2026-05-11', 0.25)] }
  near(estimateAnnual(source).amount, 82.5)
  assert.equal(estimateAnnual(source).yieldOnCost, null)
  near(estimateAnnual({ ...source, shares: 0 }).yield, 0.25)
  assert.equal(estimateAnnual({ ...source, prices: [] }), null)
})

test('即將除權息只列自選股和持股，還沒公告金額時不估算', () => {
  const item = (code, date, value) => ({ code, name: code, date, kind: '息', cash: value, stock: null, rights: null })
  const upcoming = [
    item('1707', '2027-01-05', 1.9),
    item('2330', '2026-12-30', null),
    item('0056', '2026-12-30', 0.866),
    item('0056', '2026-12-20', 1),
    item('9999', '2026-12-30', 1),
  ]
  const shares = new Map([['1707', 0], ['2330', 1000], ['0056', 1500]])
  const rows = upcomingFor(upcoming, shares, '2026-12-25')
  assert.deepEqual(rows.map(({ code, amount }) => [code, amount]), [
    ['2330', null],
    ['0056', 1299],
    ['1707', null],
  ])
})
