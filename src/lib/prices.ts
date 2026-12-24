export interface DailyPrice {
  date: string
  open: number
  high: number
  low: number
  close: number
  /** 成交股數，1 張 = 1000 股 */
  volume: number
  /** 與參考價相比的漲跌。沒有參考價時是 null，例如除權息日。 */
  change: number | null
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
