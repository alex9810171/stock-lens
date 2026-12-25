import { useMemo } from 'react'
import { isUsCode } from './markets.ts'
import { splitCloseOf } from './performance.ts'
import {
  buildPositions,
  cashFlows,
  evaluate,
  findProblem,
  xirr,
  type Holding,
  type Portfolio,
  type Position,
} from './portfolio.ts'
import { useRates, type Rates } from './useRates.ts'
import { useSeries, type SeriesResult } from './useSeries.ts'

export interface PortfolioSummary {
  positions: Position[]
  /** 目前持有、而且已經載入股價的股票，依台幣市值由大到小 */
  holdings: Holding[]
  /** 持有但沒有股價或匯率的代號。這時總計不完整 */
  missing: string[]
  series: SeriesResult
  rates: Rates
  loading: boolean
  total: Totals
}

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

const sum = <T>(items: T[], valueOf: (item: T) => number) =>
  items.reduce((total, item) => total + valueOf(item), 0)

/** 台幣合計 */
export function summarize(holdings: Holding[], positions: Position[], portfolio: Portfolio): Totals {
  const value = sum(holdings, (item) => item.valueTwd)
  const latest = holdings.reduce((date, { market }) => (market.date > date ? market.date : date), '')
  const flows = cashFlows(portfolio.trades)
  return {
    value,
    cost: sum(holdings, (item) => item.costTwd),
    change: sum(holdings, ({ shares, market }) => shares * market.change * market.rate),
    unrealized: sum(holdings, (item) => item.unrealizedTwd),
    realized: sum(positions, (item) => item.realizedTwd),
    dividends: sum(positions, (item) => item.dividendsTwd),
    fx: sum(holdings, (item) => item.unrealizedFx) + sum(positions, (item) => item.realizedFx),
    // 最後把目前市值當成全部賣出
    xirr: xirr(value > 0 ? [...flows, { date: latest, amount: value }] : flows),
  }
}

/** 載入投資組合需要的股價和匯率，並計算目前的損益 */
export function usePortfolio(portfolio: Portfolio, extraCodes: string[] = []): PortfolioSummary {
  const { positions, held } = useMemo(() => {
    // 儲存前都檢查過，只有自己改過瀏覽器資料才可能算不出來，這時不要讓整個畫面壞掉
    const positions = findProblem(portfolio.trades) ? [] : buildPositions(portfolio.trades)
    return { positions, held: positions.filter(({ shares }) => shares > 0) }
  }, [portfolio.trades])
  const codes = [...new Set([...positions.map(({ code }) => code), ...extraCodes])]
  const series = useSeries(codes)
  const rates = useRates(codes.some(isUsCode))

  return useMemo(() => {
    const holdings: Holding[] = []
    const missing: string[] = []
    for (const position of held) {
      const prices = series.data.get(position.code)?.prices ?? []
      const latest = prices.at(-1)
      const rate = position.currency === 'TWD' ? 1 : rates.latest?.rate
      if (!latest || rate === undefined) {
        missing.push(position.code)
        continue
      }
      const before = prices.at(-2)
      holdings.push(
        evaluate(position, {
          date: latest.date,
          price: latest.close,
          // 除權息日沒有參考價時，用前一天的收盤價比較
          change: latest.change ?? (before ? latest.close - splitCloseOf(before) : 0),
          rate,
        }),
      )
    }
    holdings.sort((a, b) => b.valueTwd - a.valueTwd)
    return {
      positions,
      holdings,
      missing,
      series,
      rates,
      loading: series.loading || rates.loading,
      total: summarize(holdings, positions, portfolio),
    }
  }, [positions, held, series, rates, portfolio])
}
