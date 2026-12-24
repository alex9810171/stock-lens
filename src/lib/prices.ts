import { monthsBefore } from './dates.ts'

export interface DailyPrice {
  date: string
  open: number
  high: number
  low: number
  close: number
  /** 成交股數，1 張 = 1000 股 */
  volume: number
  /** 與參考價相比的漲跌。資料沒有參考價時是 null，例如除權息日。 */
  change: number | null
  /** 是否為除權息、分割或減資等調整參考價的日子 */
  adjusted: boolean
}

export function changePercent({ close, change }: Pick<DailyPrice, 'close' | 'change'>) {
  if (change === null) return null
  const reference = close - change
  return reference > 0 ? (change / reference) * 100 : null
}

/** 簡單移動平均。資料天數不足的位置是 null。 */
export function movingAverage(values: number[], period: number): (number | null)[] {
  let sum = 0
  return values.map((value, index) => {
    sum += value - (index >= period ? values[index - period]! : 0)
    return index >= period - 1 ? sum / period : null
  })
}

/** 從某一天到最新一日的漲跌幅（%），未還原除權息。起點之前沒有資料時是 null。 */
export function performanceSince(prices: DailyPrice[], startDate: string): number | null {
  const start = prices.findLast((price) => price.date <= startDate)
  const latest = prices.at(-1)
  return start && latest ? (latest.close / start.close - 1) * 100 : null
}

/** 近 1 年盤中最高和最低的那兩天 */
export function yearRange(prices: DailyPrice[]) {
  const start = monthsBefore(prices.at(-1)!.date, 12)
  const year = prices.filter((price) => price.date >= start)
  return {
    highest: year.reduce((best, price) => (price.high > best.high ? price : best)),
    lowest: year.reduce((best, price) => (price.low < best.low ? price : best)),
  }
}

/** 從某一天起，除權息、分割或減資等調整參考價的日期 */
export const adjustmentDates = (prices: DailyPrice[], startDate: string) =>
  prices.filter(({ date, adjusted }) => adjusted && date >= startDate).map(({ date }) => date)
