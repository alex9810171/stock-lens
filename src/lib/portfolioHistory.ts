// 投資組合每天的市值和報酬，用來畫走勢圖。
import { isUsCode } from './markets.ts'
import { splitCloseOf } from './performance.ts'
import { cashFlows, sortTrades, type Trade } from './portfolio.ts'
import type { DailyPrice } from './prices.ts'

export interface RatePoint {
  date: string
  /** 1 美元等於多少台幣 */
  rate: number
}

/** 某一天或之前最近的匯率。比第一筆更早時用第一筆，沒有資料時是 undefined */
export function rateAt(points: RatePoint[], date: string): number | undefined {
  let low = 0
  let high = points.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (points[middle]!.date <= date) low = middle + 1
    else high = middle
  }
  return points[Math.max(low - 1, 0)]?.rate
}

export interface ValuePoint {
  date: string
  /** 台幣市值 */
  value: number
  /** 從第一天起的累計報酬率（%），已排除買賣造成的市值增減，包含股利 */
  growth: number
}

/** 依日期往前走，取得當天或之前最近一筆。日期要由小到大查詢 */
function createLookup<T extends { date: string }>(rows: T[]) {
  let index = -1
  return (date: string): T | undefined => {
    while (index + 1 < rows.length && rows[index + 1]!.date <= date) index += 1
    return rows[index]
  }
}

/**
 * 每檔股票在各個日期的股數，換算成「現在」的單位：之後記錄過的分割都先乘上去。
 * 搭配只還原分割的收盤價，分割當天的市值才不會跳動，也不受記錄日期和恢復交易日的差異影響。
 */
function sharesByDate(trades: Trade[]): { date: string; shares: number }[] {
  const sorted = sortTrades(trades)
  const total = sorted.reduce((sum, trade) => (trade.kind === 'split' ? sum * trade.ratio : sum), 1)
  let later = total
  let shares = 0
  return sorted.map((trade) => {
    if (trade.kind === 'split') later /= trade.ratio
    if (trade.kind === 'buy' || trade.kind === 'stock') shares += trade.shares * later
    if (trade.kind === 'sell') shares -= trade.shares * later
    return { date: trade.date, shares }
  })
}

/** 沒有股價的股票不計入，呼叫前要先確認每一檔都載入了 */
export function buildHistory(
  trades: Trade[],
  prices: Map<string, DailyPrice[]>,
  rates: RatePoint[],
): ValuePoint[] {
  const first = sortTrades(trades)[0]?.date
  if (!first) return []
  const codes = [...new Set(trades.map(({ code }) => code))]
  const dates = [...new Set(codes.flatMap((code) => (prices.get(code) ?? []).map(({ date }) => date)))]
    .filter((date) => date >= first)
    .sort()

  const holdings = codes.map((code) => ({
    sharesOn: createLookup(sharesByDate(trades.filter((trade) => trade.code === code))),
    priceOn: createLookup(prices.get(code) ?? []),
    rateOn: (date: string) => (isUsCode(code) ? (rateAt(rates, date) ?? 0) : 1),
  }))

  const flows = cashFlows(trades)
  let nextFlow = 0
  let previous = 0
  let growth = 1
  return dates.map((date) => {
    const value = holdings.reduce((sum, { sharesOn, priceOn, rateOn }) => {
      const shares = sharesOn(date)?.shares ?? 0
      const price = priceOn(date)
      return sum + (price ? shares * splitCloseOf(price) * rateOn(date) : 0)
    }, 0)
    // 假日的交易算在下一個交易日
    let paid = 0
    let received = 0
    while (nextFlow < flows.length && flows[nextFlow]!.date <= date) {
      const { amount } = flows[nextFlow]!
      if (amount < 0) paid -= amount
      else received += amount
      nextFlow += 1
    }
    // 買進當成開盤前投入，賣出和股利當成收盤後拿回，加碼金額很大時才不會扭曲當天的報酬
    const base = previous + paid
    if (base > 0) growth *= (value + received) / base
    previous = value
    return { date, value, growth: (growth - 1) * 100 }
  })
}
