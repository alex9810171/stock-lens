// 投資組合分析：依市場、產業、幣別看占比，以及每檔對損益的貢獻。金額都是台幣
import { CURRENCY_NAMES, MARKET_NAMES } from './markets.ts'
import type { Holding, Position } from './portfolio.ts'
import type { Stock } from './stocks.ts'

export interface Share {
  name: string
  value: number
  /** 占全部市值的百分比 */
  percent: number
  codes: string[]
}

export type GroupBy = 'industry' | 'market' | 'currency'

function groupName(stock: Stock, holding: Holding, by: GroupBy): string {
  if (by === 'currency') return CURRENCY_NAMES[holding.currency]
  if (by === 'market') return MARKET_NAMES[stock.market]
  // ETF 本身就分散在很多產業，單獨列一類，不歸到任何產業
  return stock.kind === 'etf' ? 'ETF' : (stock.industry ?? '沒有分類')
}

/** 依市值由大到小 */
export function groupHoldings(
  holdings: Holding[],
  stockOf: (code: string) => Stock,
  by: GroupBy,
): Share[] {
  const total = holdings.reduce((sum, { valueTwd }) => sum + valueTwd, 0)
  const groups = new Map<string, Share>()
  for (const holding of holdings) {
    const name = groupName(stockOf(holding.code), holding, by)
    const group = groups.get(name) ?? { name, value: 0, percent: 0, codes: [] }
    group.value += holding.valueTwd
    group.codes.push(holding.code)
    groups.set(name, group)
  }
  return [...groups.values()]
    .map((group) => ({ ...group, percent: total > 0 ? (group.value / total) * 100 : 0 }))
    .sort((a, b) => b.value - a.value)
}

export interface Contribution {
  code: string
  unrealized: number
  realized: number
  dividends: number
  /** 三者相加 */
  total: number
  /** 占投資組合總損益的百分比。總損益是 0 或正負混合時沒有意義，是 null */
  percent: number | null
}

/** 每檔對總損益的貢獻，包含已經賣完的。依金額由大到小 */
export function contributions(positions: Position[], holdings: Holding[]): Contribution[] {
  const unrealized = new Map(holdings.map(({ code, unrealizedTwd }) => [code, unrealizedTwd]))
  const rows = positions.map(({ code, realizedTwd, dividendsTwd }) => {
    const open = unrealized.get(code) ?? 0
    return {
      code,
      unrealized: open,
      realized: realizedTwd,
      dividends: dividendsTwd,
      total: open + realizedTwd + dividendsTwd,
    }
  })
  const sum = rows.reduce((all, { total }) => all + total, 0)
  const isOneSided = rows.every(({ total }) => total >= 0) || rows.every(({ total }) => total <= 0)
  return rows
    .map((row) => ({ ...row, percent: isOneSided && sum !== 0 ? (row.total / sum) * 100 : null }))
    .sort((a, b) => b.total - a.total)
}
