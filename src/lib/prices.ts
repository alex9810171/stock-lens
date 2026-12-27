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
  /** 興櫃期間，沒有開盤價。open 填入收盤價，只是為了畫圖，不能當成開盤價顯示 */
  isEmerging?: boolean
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

/** 開盤價至少要有這麼多天落在高低價之外，才判斷是興櫃，避免一兩筆錯誤的資料影響整段歷史 */
const EMERGING_DAYS = 5

/**
 * 找出台股上市櫃前的興櫃期間。
 * 興櫃沒有開盤價，FinMind 填的是前一日均價，常常落在當天的高低價之外。最後一次出現這種情況之前都視為興櫃。
 */
export function markEmerging(prices: DailyPrice[]): DailyPrice[] {
  const isOutside = ({ open, high, low }: DailyPrice) => open > high + 0.011 || open < low - 0.011
  if (prices.filter(isOutside).length < EMERGING_DAYS) return prices
  const last = prices.findLastIndex(isOutside)
  return prices.map((price, index) =>
    index <= last ? { ...price, open: price.close, isEmerging: true } : price,
  )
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

/** 改用還原價畫圖：開高低收乘上相同的比例。太早、沒有還原資料的日子不列出 */
export const toAdjusted = (prices: DailyPrice[]): DailyPrice[] =>
  prices.flatMap((price) => {
    if (!price.adjClose) return []
    const ratio = price.adjClose / price.close
    return {
      ...price,
      open: price.open * ratio,
      high: price.high * ratio,
      low: price.low * ratio,
      close: price.adjClose,
    }
  })

/** 開高低收都已經換算成分割後的單位，但沒有還原除權息。見 dividends.ts 的 toSplitAdjusted */
export const isSplitAdjusted = (prices: DailyPrice[]) => {
  const latest = prices.at(-1)
  return latest?.splitClose !== undefined && latest.adjClose === undefined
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
