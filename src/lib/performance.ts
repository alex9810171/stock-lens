// 區間報酬和回落。所有報酬都是百分比。
import { dividendsBetween, type DividendRecord } from './dividends.ts'
import { daysBefore, monthsBefore } from './dates.ts'
import type { DailyPrice } from './prices.ts'

/** 只還原分割的收盤價。美股的收盤價來源已經調整過 */
export const splitCloseOf = (price: DailyPrice) => price.splitClose ?? price.close
/** 還原股利和分割的收盤價。沒有還原資料時退回只看股價 */
export const totalCloseOf = (price: DailyPrice) => price.adjClose ?? splitCloseOf(price)

export type PeriodId = '1w' | '1m' | '3m' | '6m' | '1y'

export const PERIODS: { id: PeriodId; label: string }[] = [
  { id: '1w', label: '1 週' },
  { id: '1m', label: '1 個月' },
  { id: '3m', label: '3 個月' },
  { id: '6m', label: '6 個月' },
  { id: '1y', label: '1 年' },
]

const MONTHS = { '1m': 1, '3m': 3, '6m': 6, '1y': 12 }

export const periodStart = (latest: string, period: PeriodId) =>
  period === '1w' ? daysBefore(latest, 7) : monthsBefore(latest, MONTHS[period])

/** 起點是當天或之前最近的收盤價。那時還沒上市，或是太早沒有還原資料時是 null */
export function returnSince(prices: DailyPrice[], startDate: string, withDividends: boolean) {
  const start = prices.findLast(({ date }) => date <= startDate)
  const latest = prices.at(-1)
  if (!start || !latest) return null
  // 起點沒有還原價時，不能和還原過的最新價相比
  if (latest.adjClose !== undefined && start.adjClose === undefined) return null
  const valueOf = withDividends ? totalCloseOf : splitCloseOf
  return (valueOf(latest) / valueOf(start) - 1) * 100
}

/** 近 1 年股價從高點跌到低點的最大幅度，0 或負數。資料不到 1 年時用現有的部分 */
export function maxDrawdown(prices: DailyPrice[], startDate: string): number {
  let peak = 0
  let worst = 0
  for (const price of prices) {
    if (price.date < startDate) continue
    const close = splitCloseOf(price)
    peak = Math.max(peak, close)
    worst = Math.min(worst, close / peak - 1)
  }
  return worst * 100
}

/** 近 1 年每股配息合計除以最新收盤價。配股不列入 */
export function trailingYield(prices: DailyPrice[], dividends: DividendRecord[]): number | null {
  const latest = prices.at(-1)
  if (!latest) return null
  const start = monthsBefore(latest.date, 12)
  // 期間內有分割時，分割前的配息要換算成現在的股數
  const byDate = new Map(prices.map((price) => [price.date, price]))
  const total = dividendsBetween(dividends, start, latest.date).reduce((sum, { date, kind, value }) => {
    if (kind === '權') return sum
    const price = byDate.get(date)
    return sum + value * (price ? splitCloseOf(price) / price.close : 1)
  }, 0)
  return (total / latest.close) * 100
}
