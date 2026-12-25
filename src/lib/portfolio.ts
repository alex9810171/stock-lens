// 投資組合的計算：移動平均成本、已實現和未實現損益、股利、匯率影響。
// 金額分成原幣別和台幣兩種。台幣金額用每筆交易當天的匯率換算，台股的匯率是 1。
import { currencyOf, type Currency } from './markets.ts'

interface TradeBase {
  id: string
  date: string
  code: string
  /** 1 單位原幣等於多少台幣，台股是 1 */
  rate: number
  note?: string
}

export type Trade = TradeBase &
  (
    | { kind: 'buy' | 'sell'; shares: number; price: number; fee: number; tax: number }
    /** 現金股利。amount 是稅前總額，tax 是扣繳稅款和二代健保等 */
    | { kind: 'cash'; amount: number; tax: number }
    /** 股票股利，shares 是配發的股數 */
    | { kind: 'stock'; shares: number }
    /** 股票分割，ratio 是原本 1 股變成幾股 */
    | { kind: 'split'; ratio: number }
  )

export type TradeKind = Trade['kind']

export const TRADE_NAMES: Record<TradeKind, string> = {
  buy: '買進',
  sell: '賣出',
  cash: '現金股利',
  stock: '股票股利',
  split: '股票分割',
}

export interface Portfolio {
  id: string
  name: string
  trades: Trade[]
}

export interface Position {
  code: string
  currency: Currency
  shares: number
  /** 目前持股的成本，包含買進手續費 */
  cost: number
  costTwd: number
  /** 已實現損益，已扣除手續費和稅 */
  realized: number
  realizedTwd: number
  /** 已實現損益中，因為匯率變動產生的部分（台幣） */
  realizedFx: number
  /** 已領的現金股利，扣稅後 */
  dividends: number
  dividendsTwd: number
}

// 同一天的順序：分割和配股在開盤前生效，然後先買後賣
const ORDER: Record<TradeKind, number> = { split: 0, stock: 1, buy: 2, sell: 3, cash: 4 }

/** 計算損益的順序：先看日期，同一天依種類 */
export const compareTrades = (a: Trade, b: Trade): number =>
  a.date === b.date ? ORDER[a.kind] - ORDER[b.kind] : a.date < b.date ? -1 : 1

export const sortTrades = (trades: Trade[]): Trade[] => trades.toSorted(compareTrades)

/** 小數股相減後可能剩下極小的誤差，視為已經賣完 */
const DUST = 1e-6

const emptyPosition = (code: string): Position => ({
  code,
  currency: currencyOf(code),
  shares: 0,
  cost: 0,
  costTwd: 0,
  realized: 0,
  realizedTwd: 0,
  realizedFx: 0,
  dividends: 0,
  dividendsTwd: 0,
})

/** 加入一筆交易。賣出或配股時股數不足會丟出錯誤，訊息直接給使用者看 */
function applyTrade(position: Position, trade: Trade): Position {
  const next = { ...position }
  switch (trade.kind) {
    case 'buy': {
      const cost = trade.shares * trade.price + trade.fee + trade.tax
      next.shares += trade.shares
      next.cost += cost
      next.costTwd += cost * trade.rate
      return next
    }
    case 'sell': {
      if (trade.shares > position.shares + DUST) {
        throw new Error(
          `${trade.code} 在 ${trade.date} 只有 ${formatShares(position.shares)} 股，不能賣出 ${formatShares(trade.shares)} 股。`,
        )
      }
      const portion = Math.min(trade.shares / position.shares, 1)
      const cost = position.cost * portion
      const costTwd = position.costTwd * portion
      const received = trade.shares * trade.price - trade.fee - trade.tax
      next.shares -= trade.shares
      next.cost -= cost
      next.costTwd -= costTwd
      next.realized += received - cost
      next.realizedTwd += received * trade.rate - costTwd
      // 成本用賣出時的匯率換算，和當初的台幣成本相差多少
      next.realizedFx += cost * trade.rate - costTwd
      return next.shares < DUST ? { ...next, shares: 0, cost: 0, costTwd: 0 } : next
    }
    case 'cash': {
      const received = trade.amount - trade.tax
      next.dividends += received
      next.dividendsTwd += received * trade.rate
      return next
    }
    case 'stock':
    case 'split': {
      if (position.shares <= 0) {
        throw new Error(`${trade.code} 在 ${trade.date} 沒有持股，不能記錄${TRADE_NAMES[trade.kind]}。`)
      }
      // 股數增加，總成本不變，所以平均成本會下降
      next.shares = trade.kind === 'stock' ? next.shares + trade.shares : next.shares * trade.ratio
      return next
    }
  }
}

const formatShares = (shares: number) => String(Number(shares.toFixed(6)))

/** 每一檔目前的部位，包含已經賣完的。依第一次交易的順序排列 */
export function buildPositions(trades: Trade[]): Position[] {
  const positions = new Map<string, Position>()
  for (const trade of sortTrades(trades)) {
    const position = positions.get(trade.code) ?? emptyPosition(trade.code)
    positions.set(trade.code, applyTrade(position, trade))
  }
  return [...positions.values()]
}

/** 檢查整份交易紀錄是否合理。沒有問題時回傳 null */
export function findProblem(trades: Trade[]): string | null {
  try {
    buildPositions(trades)
    return null
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}

export interface MarketValue {
  /** 最新一個交易日 */
  date: string
  /** 最新收盤價（原幣別） */
  price: number
  /** 前一個交易日到最新一日的漲跌（原幣別） */
  change: number
  /** 目前匯率 */
  rate: number
}

export interface Holding extends Position {
  market: MarketValue
  /** 以下是目前持股的數字，不含已實現損益 */
  value: number
  valueTwd: number
  unrealized: number
  unrealizedTwd: number
  /** 未實現損益中，因為匯率變動產生的部分（台幣） */
  unrealizedFx: number
}

export function evaluate(position: Position, market: MarketValue): Holding {
  const value = position.shares * market.price
  const valueTwd = value * market.rate
  return {
    ...position,
    market,
    value,
    valueTwd,
    unrealized: value - position.cost,
    unrealizedTwd: valueTwd - position.costTwd,
    unrealizedFx: position.cost * market.rate - position.costTwd,
  }
}

/** 整個投資組合的台幣合計 */
export interface Totals {
  value: number
  cost: number
  /** 最新一個交易日的漲跌 */
  change: number
  unrealized: number
  realized: number
  dividends: number
  /** 損益中因為匯率變動產生的部分，包含已實現 */
  fx: number
  /** 年化報酬率（%） */
  xirr: number | null
}

/** 一段時間的現金流，買進是負數，賣出和股利是正數 */
export interface CashFlow {
  date: string
  amount: number
}

/** 每筆交易的台幣現金流。配股和分割沒有現金進出 */
export function cashFlows(trades: Trade[]): CashFlow[] {
  return sortTrades(trades).flatMap((trade): CashFlow[] => {
    const { date, rate } = trade
    if (trade.kind === 'buy') {
      return [{ date, amount: -(trade.shares * trade.price + trade.fee + trade.tax) * rate }]
    }
    if (trade.kind === 'sell') {
      return [{ date, amount: (trade.shares * trade.price - trade.fee - trade.tax) * rate }]
    }
    return trade.kind === 'cash' ? [{ date, amount: (trade.amount - trade.tax) * rate }] : []
  })
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / 86_400_000

/**
 * 年化報酬率（XIRR）：讓所有現金流折現後總和是 0 的年利率，回傳百分比。
 * 期間不到 30 天時，年化後的數字沒有參考價值，回傳 null。
 */
export function xirr(flows: CashFlow[]): number | null {
  const first = flows[0]
  if (!first || !flows.some(({ amount }) => amount > 0) || !flows.some(({ amount }) => amount < 0)) {
    return null
  }
  const start = dayNumber(first.date)
  const years = flows.map(({ date }) => (dayNumber(date) - start) / 365)
  if (Math.max(...years) < 30 / 365) return null

  const total = (rate: number) =>
    flows.reduce((sum, { amount }, index) => sum + amount / (1 + rate) ** years[index]!, 0)

  // 用二分法，比牛頓法慢一點，但不會因為起始值不好而發散
  let low = -0.9999
  let high = 1
  while (Math.sign(total(low)) === Math.sign(total(high))) {
    high *= 4
    if (high > 1e6) return null
  }
  const lowSign = Math.sign(total(low))
  for (let step = 0; step < 100; step += 1) {
    const middle = (low + high) / 2
    if (Math.sign(total(middle)) === lowSign) low = middle
    else high = middle
  }
  return ((low + high) / 2) * 100
}
