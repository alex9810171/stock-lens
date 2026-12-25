import type { DailyPrice } from './prices.ts'

export type BarSize = 'day' | 'week' | 'month'

export const BAR_SIZES: { value: BarSize; label: string }[] = [
  { value: 'day', label: '日 K' },
  { value: 'week', label: '週 K' },
  { value: 'month', label: '月 K' },
]

export const BAR_NAMES: Record<BarSize, string> = { day: '日', week: '週', month: '月' }

/** 圖上的一根 K 線 */
export interface Bar {
  /** 這段期間最後一個交易日，圖表用它當時間 */
  date: string
  /** 第一個交易日，和 date 相同代表只有一天 */
  from: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

/** 同一週（週一到週日）或同一月的日期會得到相同的文字 */
function periodOf(date: string, size: BarSize): string {
  if (size === 'day') return date
  if (size === 'month') return date.slice(0, 7)
  const day = new Date(`${date}T00:00:00Z`)
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return day.toISOString().slice(0, 10)
}

/** 合併成週 K 或月 K。最後一根可能還沒走完 */
export function toBars(prices: DailyPrice[], size: BarSize): Bar[] {
  const bars: Bar[] = []
  let period = ''
  for (const { date, open, high, low, close, volume } of prices) {
    const current = periodOf(date, size)
    const bar = bars.at(-1)
    if (!bar || current !== period) {
      bars.push({ date, from: date, open, high, low, close, volume })
      period = current
      continue
    }
    bar.date = date
    bar.high = Math.max(bar.high, high)
    bar.low = Math.min(bar.low, low)
    bar.close = close
    bar.volume += volume
  }
  return bars
}

/** 某個日期落在哪一根 K 線。日期早於第一根時是 -1 */
export const barIndexOf = (bars: Pick<Bar, 'date' | 'from'>[], date: string) =>
  bars.length > 0 && date >= bars[0]!.from ? bars.findIndex((bar) => bar.date >= date) : -1
