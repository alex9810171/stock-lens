// 股利行事曆：即將除權息的日期，以及依最近一年配息估算的全年股利
import { monthsBefore } from './dates.ts'
import { dividendsBetween, type DividendRecord } from './dividends.ts'
import { isUsCode } from './markets.ts'
import { inCurrentShares } from './performance.ts'
import type { DailyPrice } from './prices.ts'
import type { UpcomingDividend } from './siteFiles.ts'

export interface DividendSource {
  code: string
  /** 目前持有的股數，自選股是 0 */
  shares: number
  /** 目前持股的台幣成本 */
  costTwd: number
  /** 1 單位原幣等於多少台幣 */
  rate: number
  prices: DailyPrice[]
  dividends: DividendRecord[]
}

export interface AnnualEstimate {
  code: string
  shares: number
  /** 近 1 年每股現金股利（原幣別），已換算成現在的股數 */
  perShare: number
  count: number
  /** 占最新收盤價的百分比 */
  yield: number
  /** 以下只有持股才有，單位是台幣，稅前 */
  amount: number
  /** 占成本的百分比 */
  yieldOnCost: number | null
  /** 每個月的金額，第 0 項是 1 月 */
  months: number[]
}

/** 假設未來一年和過去一年的配息相同。這是估算，公司可能增加、減少或停止配息 */
export function estimateAnnual(source: DividendSource): AnnualEstimate | null {
  const { code, shares, costTwd, rate, prices, dividends } = source
  const latest = prices.at(-1)
  if (!latest) return null
  const recent = dividendsBetween(dividends, monthsBefore(latest.date, 12), latest.date)
  const paid = inCurrentShares(recent, prices).filter(({ kind }) => kind === '息')
  const months = Array<number>(12).fill(0)
  let perShare = 0
  for (const { date, value } of paid) {
    perShare += value
    months[Number(date.slice(5, 7)) - 1]! += value * shares * rate
  }
  const amount = perShare * shares * rate
  return {
    code,
    shares,
    perShare,
    count: paid.length,
    yield: (perShare / latest.close) * 100,
    amount,
    yieldOnCost: costTwd > 0 ? (amount / costTwd) * 100 : null,
    months,
  }
}

export interface UpcomingItem extends UpcomingDividend {
  shares: number
  /** 預估可以領到的現金（原幣別），金額還沒公告或沒有持股時是 null */
  amount: number | null
}

/** 只留自選股和持股，依日期排序。上市櫃公司除息前一個交易日收盤時持有，才能領到 */
export function upcomingFor(
  upcoming: UpcomingDividend[],
  shares: Map<string, number>,
  today: string,
): UpcomingItem[] {
  return upcoming
    .filter(({ code, date }) => shares.has(code) && date >= today)
    .map((item) => {
      const owned = shares.get(item.code)!
      const total = item.cash !== null && owned > 0 ? item.cash * owned : null
      // 台股現金股利發放到元，不足 1 元捨去
      const amount = total === null || isUsCode(item.code) ? total : Math.floor(total + 1e-6)
      return { ...item, shares: owned, amount }
    })
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}
