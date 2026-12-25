import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_FEES, estimateFees, taxRate } from '../src/lib/fees.ts'
import { buildPositions, cashFlows, evaluate, findProblem, xirr } from '../src/lib/portfolio.ts'
import { buildHistory, rateAt } from '../src/lib/portfolioHistory.ts'

const near = (actual, expected, digits = 6) =>
  assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} ≠ ${expected}`)
let id = 0
const trade = (date, code, kind, fields) => ({ id: String((id += 1)), date, code, kind, rate: 1, ...fields })
const buy = (date, code, shares, price, extra) =>
  trade(date, code, 'buy', { shares, price, fee: 0, tax: 0, ...extra })
const sell = (date, code, shares, price, extra) =>
  trade(date, code, 'sell', { shares, price, fee: 0, tax: 0, ...extra })
const day = (date, close, extra = {}) => ({ date, open: close, high: close, low: close, close, volume: 1, change: 0, adjusted: false, ...extra })

test('手續費有折扣和最低 20 元，只有賣出才課證交稅', () => {
  const order = (code, kind, amount, date = '2026-12-24') => ({ code, date, kind, amount })
  // 2330 買 1000 股 2120 元：2,120,000 × 0.1425% = 3021
  assert.deepEqual(estimateFees(order('2330', 'buy', 2_120_000), DEFAULT_FEES), { fee: 3021, tax: 0 })
  assert.deepEqual(estimateFees(order('2330', 'sell', 2_120_000), { discount: 0.6, minimum: 20 }), {
    fee: 1812,
    tax: 6360,
  })
  assert.equal(estimateFees(order('2330', 'buy', 1000), DEFAULT_FEES).fee, 20)
  assert.equal(estimateFees(order('2330', 'buy', 1000), { discount: 0.28, minimum: 1 }).fee, 1)
  assert.equal(estimateFees(order('0050', 'sell', 100_000), DEFAULT_FEES).tax, 100)
  assert.deepEqual(estimateFees(order('AAPL', 'sell', 100_000), DEFAULT_FEES), { fee: 0, tax: 0 })
})

test('債券 ETF 停徵證交稅到 2026 年底', () => {
  assert.equal(taxRate('00679B', '2026-12-31'), 0)
  assert.equal(taxRate('00679B', '2027-01-04'), 0.001)
  assert.equal(taxRate('2330', '2026-12-24'), 0.003)
})

test('移動平均成本：加碼後平均，部分賣出後平均成本不變', () => {
  const [position] = buildPositions([
    buy('2026-01-05', '2330', 1000, 100, { fee: 142 }),
    buy('2026-02-05', '2330', 1000, 120, { fee: 171 }),
    sell('2026-03-05', '2330', 500, 130, { fee: 92, tax: 195 }),
  ])
  // 總成本 100,142 + 120,171 = 220,313，每股 110.1565
  assert.equal(position.shares, 1500)
  near(position.cost, 220_313 * 0.75)
  near(position.cost / position.shares, 110.1565)
  // 收回 65,000 − 287 = 64,713，成本 55,078.25
  near(position.realized, 64_713 - 55_078.25)
  near(position.realizedTwd, position.realized)
})

test('配股和分割只改變股數，總成本不變；現金股利另外計算', () => {
  const [position] = buildPositions([
    buy('2026-01-05', '2330', 1000, 100),
    trade('2026-07-01', '2330', 'stock', { shares: 50 }),
    trade('2026-07-20', '2330', 'cash', { amount: 3000, tax: 63 }),
    trade('2026-09-01', '2330', 'split', { ratio: 4 }),
  ])
  assert.equal(position.shares, 4200)
  assert.equal(position.cost, 100_000)
  assert.equal(position.dividends, 2937)
  near(position.cost / position.shares, 23.8095238)
})

test('反分割和零股：賣光後成本歸零，重新買進重新計算', () => {
  const [position] = buildPositions([
    buy('2026-01-05', 'AAPL', 0.3, 100, { rate: 30 }),
    buy('2026-01-06', 'AAPL', 0.1, 100, { rate: 30 }),
    sell('2026-02-05', 'AAPL', 0.4, 110, { rate: 31 }),
    buy('2026-03-05', 'AAPL', 10, 120, { rate: 32 }),
    trade('2026-04-01', 'AAPL', 'split', { ratio: 0.1 }),
  ])
  assert.equal(position.shares, 1)
  assert.equal(position.cost, 1200)
  near(position.realized, 4)
})

test('跨幣別：損益拆成股價和匯率兩部分，加起來等於台幣損益', () => {
  const [position] = buildPositions([
    buy('2026-01-05', 'AAPL', 10, 200, { fee: 5, rate: 30 }),
    buy('2026-02-05', 'AAPL', 10, 220, { fee: 5, rate: 32 }),
    sell('2026-03-05', 'AAPL', 5, 250, { fee: 5, rate: 33 }),
  ])
  // 成本 2,005 + 2,205 = 4,210 美元；台幣 60,150 + 70,560 = 130,710
  near(position.cost, 4210 * 0.75)
  near(position.costTwd, 130_710 * 0.75)
  // 賣 5 股：收 1,245 美元，成本 1,052.5 美元、32,677.5 台幣
  near(position.realized, 192.5)
  near(position.realizedTwd, 1245 * 33 - 32_677.5)
  near(position.realizedFx, 1052.5 * 33 - 32_677.5)
  near(position.realizedTwd, position.realized * 33 + position.realizedFx)

  const holding = evaluate(position, { date: '2026-04-01', price: 260, change: 2, rate: 31 })
  near(holding.value, 3900)
  near(holding.unrealized, 3900 - 3157.5)
  near(holding.unrealizedTwd, 3900 * 31 - 98_032.5)
  near(holding.unrealizedTwd, holding.unrealized * 31 + holding.unrealizedFx)
})

test('賣出超過持股、沒有持股卻配股時說明原因', () => {
  const trades = [buy('2026-01-05', '2330', 100, 100), sell('2026-01-04', '2330', 50, 100)]
  assert.match(findProblem(trades), /2330 在 2026-01-04 只有 0 股，不能賣出 50 股/)
  assert.match(findProblem([trade('2026-01-05', '0050', 'split', { ratio: 4 })]), /沒有持股/)
  // 同一天先買後賣
  assert.equal(findProblem([sell('2026-01-05', '2330', 100, 101), buy('2026-01-05', '2330', 100, 100)]), null)
})

test('XIRR 和手算、Excel 說明文件的案例相同', () => {
  // 一年後 100 變 110
  near(xirr([{ date: '2025-01-01', amount: -100 }, { date: '2026-01-01', amount: 110 }]), 10, 4)
  // Microsoft 文件的 XIRR 範例，答案是 37.3362535%
  near(
    xirr([
      { date: '2008-01-01', amount: -10_000 },
      { date: '2008-03-01', amount: 2750 },
      { date: '2008-10-30', amount: 4250 },
      { date: '2009-02-15', amount: 3250 },
      { date: '2009-04-01', amount: 2750 },
    ]),
    37.3362535,
    4,
  )
  assert.ok(xirr([{ date: '2025-01-01', amount: -100 }, { date: '2026-01-01', amount: 20 }]) < -79)
  // 不到一個月、只有買進時不計算
  assert.equal(xirr([{ date: '2026-12-01', amount: -100 }, { date: '2026-12-20', amount: 110 }]), null)
  assert.equal(xirr([{ date: '2025-01-01', amount: -100 }]), null)
})

test('現金流用交易當天的匯率換成台幣，配股和分割不列入', () => {
  const flows = cashFlows([
    buy('2026-01-05', 'AAPL', 10, 100, { fee: 1, rate: 30 }),
    trade('2026-02-05', 'AAPL', 'split', { ratio: 2 }),
    trade('2026-03-05', 'AAPL', 'cash', { amount: 10, tax: 3, rate: 31 }),
    sell('2026-04-05', 'AAPL', 20, 60, { fee: 2, tax: 1, rate: 32 }),
  ])
  assert.deepEqual(flows, [
    { date: '2026-01-05', amount: -30_030 },
    { date: '2026-03-05', amount: 217 },
    { date: '2026-04-05', amount: 1197 * 32 },
  ])
})

test('市值走勢：分割當天不跳動，加碼不算報酬', () => {
  // 收盤價來源已依分割調整：實際是 100 → 110 → 分割 → 55 → 66
  const prices = new Map([
    ['AAPL', [day('2026-01-05', 50), day('2026-01-06', 55), day('2026-01-07', 55), day('2026-01-08', 66)]],
  ])
  const rates = [{ date: '2026-01-01', rate: 30 }, { date: '2026-01-08', rate: 31 }]
  const trades = [
    buy('2026-01-05', 'AAPL', 10, 100, { rate: 30 }),
    // 分割日期記早一天，市值也不能跳動
    trade('2026-01-06', 'AAPL', 'split', { ratio: 2 }),
    buy('2026-01-07', 'AAPL', 20, 55, { rate: 30 }),
  ]
  const history = buildHistory(trades, prices, rates)
  assert.deepEqual(history.map(({ value }) => value), [30_000, 33_000, 66_000, 40 * 66 * 31])
  near(history[1].growth, 10)
  near(history[2].growth, 10)
  near(history[3].growth, (1.1 * 1.2 * (31 / 30) - 1) * 100)
})

test('台股分割用還原分割後的股價，停止交易期間市值不變', () => {
  const prices = new Map([
    ['0050', [day('2025-06-10', 188.65, { splitClose: 47.1625 }), day('2025-06-18', 47.57, { splitClose: 47.57 })]],
  ])
  const history = buildHistory(
    [buy('2025-06-10', '0050', 1000, 188.65), trade('2025-06-18', '0050', 'split', { ratio: 4 })],
    prices,
    [],
  )
  near(history[0].value, 188_650)
  near(history[1].value, 190_280)
})

test('匯率用當天或之前最近一筆，太早時用第一筆', () => {
  const points = ['2026-01-02', '2026-01-05', '2026-01-08'].map((date, index) => ({ date, rate: 30 + index }))
  const dates = ['2025-12-01', '2026-01-02', '2026-01-04', '2026-01-08', '2026-02-01']
  assert.deepEqual(dates.map((date) => rateAt(points, date)), [30, 30, 30, 32, 32])
  assert.equal(rateAt([], '2026-01-01'), undefined)
})

test('股利和賣出算進報酬，賣光後報酬率維持不變', () => {
  const prices = new Map([['2330', [day('2026-01-05', 100), day('2026-01-06', 95), day('2026-01-07', 95), day('2026-01-08', 200)]]])
  const history = buildHistory(
    [
      buy('2026-01-05', '2330', 100, 100),
      trade('2026-01-06', '2330', 'cash', { amount: 500, tax: 0 }),
      sell('2026-01-07', '2330', 100, 95),
    ],
    prices,
    [],
  )
  near(history[1].growth, 0)
  near(history[2].growth, 0)
  assert.equal(history[3].value, 0)
  near(history[3].growth, 0)
})
