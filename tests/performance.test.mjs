import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  adjustedSince,
  inferUsDividends,
  toSplitAdjusted,
  toSplitAdjustedDividends,
  unexplainedHalts,
  withAdjustedCloses,
} from '../src/lib/dividends.ts'
import {
  comparablePart,
  inCurrentShares,
  maxDrawdown,
  returnSince,
  trailingYield,
} from '../src/lib/performance.ts'
import { changePercent, isSplitAdjusted, toAdjusted } from '../src/lib/prices.ts'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`)
const price = (date, close, extra = {}) => ({
  date,
  open: close,
  high: close + 1,
  low: close - 1,
  close,
  volume: 1000,
  change: 0,
  adjusted: false,
  ...extra,
})

const prices = [
  price('2026-01-02', 100),
  price('2026-03-02', 95),
  price('2026-06-01', 24),
  price('2026-12-24', 30),
]
// 3 月除息 5 元，股價剛好落在參考價；6 月 1 股分割成 4 股
const dividends = [{ date: '2026-03-02', kind: '息', before: 100, after: 95, value: 5 }]
const splits = [{ date: '2026-06-01', before: 96, after: 24 }]

test('還原價：股價漲跌只還原分割，含息報酬另外還原股利', () => {
  const adjusted = withAdjustedCloses(prices, dividends, splits)
  assert.deepEqual(adjusted.map((row) => row.splitClose), [25, 23.75, 24, 30])
  near(adjusted[0].adjClose, 23.75)
  near(returnSince(adjusted, '2026-01-02', false), 20)
  // 100 元買 1 股，5 元配息以 95 元買回 1/19 股，分割後共 4.2105 股，值 126.3158 元
  near(returnSince(adjusted, '2026-01-02', true), (30 / 23.75 - 1) * 100)
  near(returnSince(adjusted, '2026-01-02', true), 26.315789473684203)
  assert.equal(returnSince(adjusted, '2025-12-31', true), null)
})

test('只換算分割：開高低收、漲跌和成交量都改成現在的單位，除權息不變', () => {
  const raw = [
    price('2026-03-02', 95, { change: -5 }),
    // 面額變更的來源沒有漲跌，分割前一天收盤 96，參考價 24
    price('2026-06-01', 25.2, { change: null, adjusted: true }),
    price('2026-12-24', 30, { change: 1 }),
  ]
  const [before, resumed, latest] = toSplitAdjusted(raw, splits)
  assert.deepEqual([before.open, before.high, before.low, before.close], [23.75, 24, 23.5, 23.75])
  assert.deepEqual([before.change, before.volume], [-1.25, 4000])
  near(changePercent(before), changePercent(raw[0]))
  near(resumed.change, 1.2)
  assert.equal(resumed.adjusted, false)
  assert.deepEqual(latest, { ...raw[2], isConverted: true })

  assert.ok(isSplitAdjusted(toSplitAdjusted(raw, [])))
  assert.ok(!isSplitAdjusted(raw))
  assert.ok(!isSplitAdjusted(withAdjustedCloses(raw, dividends, splits)))
})

test('先換算分割再還原股利，結果和本機版直接計算相同', () => {
  const converted = toSplitAdjusted(prices, splits)
  const paid = toSplitAdjustedDividends(dividends, splits)
  // 分割前每股配 5 元，換算成 1 股變 4 股之後是 1.25 元
  assert.deepEqual(paid, [{ ...dividends[0], before: 25, after: 23.75, value: 1.25 }])
  assert.deepEqual(inCurrentShares(paid, converted), inCurrentShares(dividends, withAdjustedCloses(prices, dividends, splits)))
  // 分割之後的股利不變
  assert.deepEqual(toSplitAdjustedDividends([{ ...dividends[0], date: '2026-06-01' }], splits)[0].value, 5)

  const local = withAdjustedCloses(prices, dividends, splits)
  const open = withAdjustedCloses(converted, paid, [])
  assert.ok(isSplitAdjusted(open))
  open.forEach((row, index) => {
    near(row.adjClose, local[index].adjClose)
    near(row.splitClose, local[index].splitClose)
  })
  near(returnSince(open, '2026-01-02', true), returnSince(local, '2026-01-02', true))
  near(trailingYield(open, paid), trailingYield(local, dividends))
})

test('連續分割和反分割時，比例要相乘', () => {
  const twice = [...splits, { date: '2026-09-01', before: 10, after: 40 }]
  assert.deepEqual(
    toSplitAdjusted([price('2026-01-02', 100), price('2026-07-01', 25), price('2026-12-24', 90)], twice)
      .map(({ close, volume }) => [close, volume]),
    [[100, 1000], [100, 250], [90, 1000]],
  )
})

test('除息日當天買進不能領到股利', () => {
  const adjusted = withAdjustedCloses(prices, dividends, splits)
  near(returnSince(adjusted, '2026-03-02', true), returnSince(adjusted, '2026-03-02', false))
})

test('畫還原價時，開高低收使用相同的比例', () => {
  const [first] = toAdjusted(withAdjustedCloses(prices, dividends, splits))
  near(first.close, 23.75)
  near(first.high, 101 * 0.2375)
  // 沒有還原資料的日子不列出，不能和還原價畫在同一張圖
  assert.deepEqual(toAdjusted([price('2026-01-02', 100)]), [])
})

test('除權息紀錄開始之前，以及查不到紀錄的減資之前，不提供還原價', () => {
  const halted = [
    price('2002-07-01', 60),
    price('2007-09-19', 19.2),
    // 減資後恢復交易，來源沒有參考價
    price('2007-10-09', 23.45, { change: null }),
    price('2007-10-11', 23),
    // 冷門股幾天沒有成交，不是減資
    price('2007-10-25', 23.2, { change: null }),
  ]
  assert.deepEqual(unexplainedHalts(halted, [], []), ['2007-10-09'])
  const adjusted = withAdjustedCloses(halted, [], [])
  assert.deepEqual(adjusted.map((row) => row.adjClose), [undefined, undefined, 23.45, 23, 23.2])
  // 起點沒有還原價時不計算報酬
  assert.equal(returnSince(adjusted, '2007-09-20', true), null)
  assert.equal(returnSince(adjusted, '2007-09-20', false), null)

  // 2008 年以前上櫃的除權息沒有紀錄，由股價的跡象判斷。除息日遇到颱風休市時算在下一個交易日
  const missed = [price('2008-07-25', 100), price('2008-07-29', 90, { change: null, adjusted: true })]
  assert.equal(adjustedSince(missed, [], []), '2008-07-29')
  const typhoon = [{ date: '2008-07-28', kind: '息', before: 100, after: 91, value: 9 }]
  assert.equal(adjustedSince(missed, typhoon, []), '2003-05-01')
  // 轉上市的第一天也沒有參考價，但不是漏掉紀錄
  const listed = [price('2024-01-24', 100), price('2024-01-25', 90, { change: null, adjusted: true })]
  assert.equal(adjustedSince(listed, [], []), '2003-05-01')

  const reduction = [{ date: '2007-10-09', before: 19.2, after: 24.35, isReduction: true }]
  assert.deepEqual(unexplainedHalts(halted, [], reduction), [])
  const complete = withAdjustedCloses(halted, [], reduction)
  assert.equal(complete[0].adjClose, undefined)
  near(complete[1].adjClose, 24.35)
})

test('最大回落用還原分割後的股價，不會把分割當成大跌', () => {
  const adjusted = withAdjustedCloses(prices, dividends, splits)
  near(maxDrawdown(adjusted, '2026-01-01'), -5)
  near(maxDrawdown(adjusted, '2026-06-01'), 0)
})

test('殖利率把分割前的配息換算成現在的股數，不計算配股', () => {
  const adjusted = withAdjustedCloses(prices, dividends, splits)
  // 分割前每股配 5 元，相當於現在的 1.25 元
  near(trailingYield(adjusted, dividends), (1.25 / 30) * 100)
  near(trailingYield(adjusted, [{ ...dividends[0], kind: '權' }]), 0)
  // 同一天除權又除息，分不出現金有多少
  assert.equal(trailingYield(adjusted, [{ ...dividends[0], kind: '權息' }]), null)
})

test('配息換算成現在的股數，除息日休市時用下一個交易日', () => {
  const adjusted = withAdjustedCloses(prices, dividends, splits)
  const [before, after] = inCurrentShares(
    [{ ...dividends[0], date: '2026-02-28' }, { ...dividends[0], date: '2026-12-01' }],
    adjusted,
  )
  near(before.value, 1.25)
  near(after.value, 5)
})

test('比較報酬時略過沒有還原資料的早期股價', () => {
  const early = [price('2001-01-02', 10), price('2026-01-02', 100, { adjClose: 95 })]
  assert.deepEqual(comparablePart(early).map(({ date }) => date), ['2026-01-02'])
  assert.equal(comparablePart(prices), prices)
})

test('由美股還原價推算除息日和金額', () => {
  // 100 元的股票配息 2 元，之前的還原價都要乘上 0.98
  const us = [
    price('2026-05-08', 90, { adjClose: 88.2 }),
    price('2026-05-11', 100, { adjClose: 98 }),
    price('2026-05-12', 99, { adjClose: 99 }),
  ]
  const [found, ...others] = inferUsDividends(us)
  assert.equal(others.length, 0)
  assert.equal(found.date, '2026-05-12')
  near(found.value, 2)
  // 低價股的還原價只有 2 位小數，四捨五入會產生 0.007 元左右的假配息，不能列出
  const rounding = [
    price('2026-05-11', 27.52, { adjClose: 26.01 }),
    price('2026-05-12', 27.31, { adjClose: 25.82 }),
    price('2026-05-13', 27.3, { adjClose: 26.06 }),
  ]
  const [real, ...fake] = inferUsDividends(rounding)
  assert.deepEqual([real.date, fake.length], ['2026-05-13', 0])
  assert.ok(Math.abs(real.value - 0.26) < 0.02)
})
