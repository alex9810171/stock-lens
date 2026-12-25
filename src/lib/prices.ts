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
  /** 還原除權息和分割後的收盤價。沒有還原資料時省略 */
  adjClose?: number
  /** 只還原分割的收盤價。台股才有，美股的收盤價來源已經調整過 */
  splitClose?: number
}

/** 來源的一筆原始資料。沒有成交價的日子，開高低收都是 0。 */
export interface PriceRecord {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
  /** 來源提供的漲跌。除權息日，以及前一天沒有成交價時固定是 0。 */
  change: number
  adjClose?: number
}

/** 略過沒有成交價的日子，並判斷漲跌是否可用。FinMind 和證交所的表示方式相同，所以共用。 */
export function toDailyPrices(records: PriceRecord[]): DailyPrice[] {
  const prices: DailyPrice[] = []
  let followsGap = true
  for (const record of records) {
    // 沒有成交價的日子，畫出來會變成跌到 0 元
    if (!(record.open > 0 && record.high > 0 && record.low > 0 && record.close > 0)) {
      followsGap = true
      continue
    }
    const previousClose = prices.at(-1)?.close
    // 來源沒有參考價時漲跌是 0。收盤價有變動就不能當成平盤
    const missingReference = record.change === 0 && record.close !== previousClose
    // 參考價和前一日收盤價不同，就是除權息或分割。前一天沒有成交價時無法判斷
    const adjusted =
      !followsGap &&
      previousClose !== undefined &&
      Math.abs(record.close - record.change - previousClose) > 0.011
    prices.push({ ...record, change: missingReference ? null : record.change, adjusted })
    followsGap = false
  }
  return prices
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

/** 改用還原價畫圖：開高低收乘上相同的比例。沒有還原資料的日子維持原價 */
export const toAdjusted = (prices: DailyPrice[]): DailyPrice[] =>
  prices.map((price) => {
    if (!price.adjClose) return price
    const ratio = price.adjClose / price.close
    return {
      ...price,
      open: price.open * ratio,
      high: price.high * ratio,
      low: price.low * ratio,
      close: price.adjClose,
    }
  })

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
