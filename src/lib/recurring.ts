// 定期定額試算：用過去的還原價計算，每月固定日期投入固定金額。只呈現過去的結果，不做預測。
import { splitCloseOf, totalCloseOf } from './performance.ts'
import type { RatePoint } from './portfolioHistory.ts'
import { xirr, type CashFlow } from './portfolio.ts'
import type { DailyPrice } from './prices.ts'

export interface PlanItem {
  code: string
  /** 占每月金額的比例，合計是 1 */
  weight: number
  prices: DailyPrice[]
  /** 美股才有。用每次投入當天的匯率換算 */
  rates?: RatePoint[]
}

export interface RecurringPlan {
  /** 每月投入的台幣金額 */
  monthly: number
  /** 開始日期，也決定每月幾日投入 */
  start: string
  items: PlanItem[]
}

export interface PlanPoint {
  date: string
  /** 累計投入 */
  invested: number
  /** 定期定額的含配息市值 */
  value: number
  /** 第一天就把全部金額一次投入的含配息市值 */
  lumpSum: number
}

export interface PlanResult {
  points: PlanPoint[]
  /** 投入幾次 */
  count: number
  invested: number
  value: number
  /** 年化報酬率（%），期間太短時是 null */
  xirr: number | null
  lumpSum: { value: number; xirr: number | null }
  /** 配息以外，只看股價漲跌的市值，用來說明配息的影響 */
  valueWithoutDividends: number
}

/** 每個月的投入日。該月沒有這一天時，用當月最後一天 */
export function monthlyDates(start: string, end: string): string[] {
  const [year, month, day] = start.split('-').map(Number) as [number, number, number]
  const dates: string[] = []
  for (let offset = 0; ; offset += 1) {
    const lastDay = new Date(Date.UTC(year, month + offset, 0)).getUTCDate()
    const date = new Date(Date.UTC(year, month - 1 + offset, Math.min(day, lastDay)))
      .toISOString()
      .slice(0, 10)
    if (date > end) return dates
    dates.push(date)
  }
}

/** 某一天或之後第一個交易日。休市時順延 */
const nextIndex = (prices: { date: string }[], date: string) =>
  prices.findIndex((price) => price.date >= date)

/**
 * 計算試算結果。買進價用當天收盤價，股數可以是小數，不計手續費和稅。
 * 還原價等於把配息全部買回同一檔，所以市值 = 投入金額 × 最新還原價 ÷ 買進當天還原價。
 */
export function simulate({ monthly, start, items }: RecurringPlan): PlanResult | null {
  const usable = items.filter(({ prices }) => prices.length > 0)
  if (usable.length === 0 || usable.length < items.length || !(monthly > 0)) return null
  // 全部標的都有還原價，才能從這一天開始
  const earliest = usable.reduce((latest, { prices }) => {
    const first = prices.find(({ adjClose }) => adjClose !== undefined)?.date ?? '9999-12-31'
    return first > latest ? first : latest
  }, start)
  if (earliest > start) return null
  const end = usable.reduce((earliestEnd, { prices }) => {
    const last = prices.at(-1)!.date
    return last < earliestEnd ? last : earliestEnd
  }, '9999-12-31')
  const planned = monthlyDates(start, end)
  if (planned.length === 0) return null

  // 每個標的把每次投入換算成「還原股數」，之後乘上當天的還原價和匯率就是市值
  const holdings = usable.map(({ weight, prices, rates }) => {
    const rateOn = (date: string) =>
      rates === undefined ? 1 : ((rates.findLast((row) => row.date <= date) ?? rates[0])?.rate ?? 0)
    const buys = planned.flatMap((date) => {
      const index = nextIndex(prices, date)
      if (index < 0) return []
      const price = prices[index]!
      const amount = (monthly * weight) / rateOn(price.date)
      return [{ date: price.date, total: amount / totalCloseOf(price), split: amount / splitCloseOf(price) }]
    })
    return { prices, rateOn, buys, weight }
  })
  const buyDates = planned.flatMap((date) => {
    const index = nextIndex(usable[0]!.prices, date)
    return index < 0 ? [] : [usable[0]!.prices[index]!.date]
  })
  const count = buyDates.length
  if (count === 0 || holdings.some(({ buys }) => buys.length !== count)) return null

  const dates = [...new Set(usable.flatMap(({ prices }) => prices.map(({ date }) => date)))]
    .filter((date) => date >= buyDates[0]! && date <= end)
    .sort()
  const cursors = holdings.map(() => -1)
  const totalInvested = monthly * count
  const valueOn = (date: string, shares: (order: number) => number, field: typeof totalCloseOf) =>
    holdings.reduce((sum, { prices, rateOn }, order) => {
      while (cursors[order]! + 1 < prices.length && prices[cursors[order]! + 1]!.date <= date) {
        cursors[order]! += 1
      }
      const price = prices[cursors[order]!]
      return price ? sum + shares(order) * field(price) * rateOn(date) : sum
    }, 0)

  const lumpShares = holdings.map(({ prices, rateOn, weight }) => {
    const price = prices[nextIndex(prices, planned[0]!)]!
    return (totalInvested * weight) / rateOn(price.date) / totalCloseOf(price)
  })
  const points = dates.map((date): PlanPoint => {
    const owned = holdings.map(({ buys }) =>
      buys.reduce((sum, buy) => (buy.date <= date ? sum + buy.total : sum), 0),
    )
    return {
      date,
      invested: monthly * buyDates.filter((day) => day <= date).length,
      value: valueOn(date, (order) => owned[order]!, totalCloseOf),
      lumpSum: valueOn(date, (order) => lumpShares[order]!, totalCloseOf),
    }
  })
  const last = points.at(-1)!
  const flows: CashFlow[] = buyDates.map((date) => ({ date, amount: -monthly }))
  const splitShares = holdings.map(({ buys }) => buys.reduce((sum, { split }) => sum + split, 0))
  return {
    points,
    count,
    invested: totalInvested,
    value: last.value,
    xirr: xirr([...flows, { date: last.date, amount: last.value }]),
    lumpSum: {
      value: last.lumpSum,
      xirr: xirr([
        { date: buyDates[0]!, amount: -totalInvested },
        { date: last.date, amount: last.lumpSum },
      ]),
    },
    valueWithoutDividends: valueOn(last.date, (order) => splitShares[order]!, splitCloseOf),
  }
}
