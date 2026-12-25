// 本益比河流圖：把幾個固定的本益比乘上當時的每股盈餘，看股價落在哪個區間
import type { Valuation } from './fundamentals.ts'
import type { DailyPrice } from './prices.ts'

export interface ValuationBand {
  dates: string[]
  closes: number[]
  /** 由低到高，values 是該本益比對應的股價 */
  bands: { per: number; values: (number | null)[] }[]
}

const LEVELS = 5

/** 從這段期間最低到最高的本益比，平均分成 5 條線。資料太少或都虧損時是 null */
export function buildBand(valuations: Valuation[], prices: DailyPrice[]): ValuationBand | null {
  const closes = new Map(prices.map(({ date, close }) => [date, close]))
  const rows = valuations.filter(({ date }) => closes.has(date))
  const known = rows.flatMap(({ per }) => (per === null ? [] : [per])).sort((a, b) => a - b)
  if (known.length < 60) return null
  // 去掉最高和最低的 2%，避免獲利接近 0 時的極端本益比把圖壓扁
  const at = (share: number) => known[Math.round((known.length - 1) * share)]!
  const [low, high] = [at(0.02), at(0.98)]
  if (!(high > low)) return null
  return {
    dates: rows.map(({ date }) => date),
    closes: rows.map(({ date }) => closes.get(date)!),
    bands: Array.from({ length: LEVELS }, (_, index) => {
      const per = low + ((high - low) * index) / (LEVELS - 1)
      // 當天的近四季每股盈餘 = 股價 ÷ 本益比
      const values = rows.map((row) => (row.per === null ? null : (closes.get(row.date)! / row.per) * per))
      return { per, values }
    }),
  }
}
