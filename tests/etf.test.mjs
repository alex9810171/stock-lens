import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  alignCharts,
  compareEtfs,
  describeEtfs,
  dividendGain,
  paidDividends,
  summarizeEtf,
} from '../src/lib/etf.ts'
import { parseEtfOptions, toggleEtf } from '../src/lib/etfStore.ts'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`)
const price = (date, close, adjClose = close, splitClose = close) => ({
  date,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1000,
  change: 0,
  adjusted: false,
  adjClose,
  splitClose,
})
const etf = (code, name, prices, dividends = []) => ({ code, name, prices, dividends })

const tw = etf(
  '0050',
  '元大台灣50',
  [price('2025-12-23', 80, 76), price('2026-11-24', 100, 95), price('2026-12-22', 95), price('2026-12-24', 105)],
  [{ date: '2026-12-22', kind: '息', before: 100, after: 95, value: 5 }],
)
const us = etf('VOO', 'Vanguard S&P 500', [
  price('2025-12-23', 500),
  price('2026-11-23', 600),
  price('2026-12-23', 660),
  price('2026-12-24', 630),
])

test('從同一天開始比較，休市日沿用前一天的收盤價', () => {
  const { dates, lines, shortenedBy } = compareEtfs([tw, us], '2026-11-24')
  assert.deepEqual(dates, ['2026-11-24', '2026-12-22', '2026-12-23', '2026-12-24'])
  assert.deepEqual(lines[0].price.map((value) => value.toFixed(2)), ['0.00', '-5.00', '-5.00', '5.00'])
  // 除息當天股價跌 5%，含息報酬是 0
  assert.deepEqual(lines[0].total.map((value) => value.toFixed(2)), ['0.00', '0.00', '0.00', '10.53'])
  // 美股 11-24 沒有資料，起點是前一個交易日
  assert.deepEqual(lines[1].price.map((value) => value.toFixed(2)), ['0.00', '0.00', '10.00', '5.00'])
  assert.equal(shortenedBy, undefined)
})

test('其中一檔比較晚上市時，全部改從那天開始', () => {
  const young = etf('00999', '新 ETF', [price('2026-12-22', 10), price('2026-12-24', 11)])
  const { dates, lines, shortenedBy } = compareEtfs([tw, young], '2026-11-24')
  assert.equal(dates[0], '2026-12-22')
  assert.deepEqual(shortenedBy, { name: '新 ETF', date: '2026-12-22' })
  near(lines[0].price.at(-1), (105 / 95 - 1) * 100)
  assert.deepEqual(compareEtfs([etf('X', 'X', [])], '2026-01-01'), { dates: [], lines: [] })
})

test('K 線依日期對齊，休市日留空，均線只算交易日', () => {
  const { dates, charts } = alignCharts([tw, us], '2026-12-01', [2])
  assert.deepEqual(dates, ['2026-12-22', '2026-12-23', '2026-12-24'])
  assert.deepEqual(charts[0].bars[1], { date: '2026-12-23' })
  assert.deepEqual(charts[1].bars.map((bar) => bar.close), [undefined, 660, 630])
  assert.deepEqual(charts[0].averages[0], [97.5, null, 100])
})

test('分割前的 K 線換算成分割後的價格和股數', () => {
  const split = etf('0050', '元大台灣50', [price('2026-12-22', 400, 100, 100), price('2026-12-23', 101)])
  const [{ bars }] = alignCharts([split], '2026-12-01', []).charts
  assert.deepEqual([bars[0].open, bars[0].close, bars[0].volume], [100, 100, 4000])
})

test('表格：各期間報酬、配息貢獻、殖利率和回落', () => {
  const row = summarizeEtf(tw)
  near(row.price['1y'], 31.25)
  near(row.total['1y'], (105 / 76 - 1) * 100)
  near(row.price['1m'], 5)
  near(dividendGain(row, '1m'), (105 / 95 - 1) * 100 - 5)
  near(row.dividendYield, (5 / 105) * 100)
  near(row.drawdown, -5)
  assert.equal(row.isYoung, false)
  assert.deepEqual(paidDividends(tw, '2026-11-24'), { count: 1, amount: 5 })
  assert.deepEqual(paidDividends(tw, '2026-12-22'), { count: 0, amount: 0 })

  const young = summarizeEtf(etf('00999', '新 ETF', [price('2026-12-22', 10), price('2026-12-24', 11)]))
  assert.equal(young.isYoung, true)
  assert.equal(young.price['1m'], null)
  assert.equal(dividendGain(young, '1m'), null)
  assert.equal(summarizeEtf(etf('X', 'X', [])), null)
})

test('重點文字只描述事實，沒有買賣建議', () => {
  const rows = [summarizeEtf(tw), summarizeEtf(us)]
  assert.deepEqual(describeEtfs(rows, '1m', true), [
    '漲幅最大的是元大台灣50（+10.53%），最小的是Vanguard S&P 500（+5.00%）。',
    '其他 1 檔中，有 0 檔的報酬高於元大台灣50（+10.53%）。',
    '近 1 年從高點回落最少的是Vanguard S&P 500（−4.55%），最多的是元大台灣50（−5.00%）。',
    '配息影響最大的是元大台灣50：股價 +5.00%，含息 +10.53%。',
  ])
  assert.equal(describeEtfs(rows, '1m', false).length, 3)
  assert.doesNotMatch(describeEtfs(rows, '1m', true).join(''), /建議|值得|適合|買進|賣出/)
  assert.deepEqual(describeEtfs([rows[0]], '1m', true), [])
})

test('最多選 3 檔，取消一檔後其他的位置不變', () => {
  const { slots } = parseEtfOptions(undefined)
  assert.deepEqual(slots, ['0050', '00878', 'VOO'])
  assert.equal(toggleEtf(slots, 'QQQ'), false)
  const removed = toggleEtf(slots, '00878')
  assert.deepEqual(removed, ['0050', null, 'VOO'])
  assert.deepEqual(toggleEtf(removed, 'QQQ'), ['0050', 'QQQ', 'VOO'])
})
