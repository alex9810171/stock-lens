// 累積的證交所開放資料，網站讀取的格式：一檔股票一個檔，由 scripts/build-stock-files.ts 產生。
// 為了縮小檔案，每筆資料用陣列存放。這裡定義欄位順序，並轉成程式使用的格式。
import type { MonthlyRevenue, QuarterlyEps, Valuation } from './fundamentals.ts'
import type { PriceRecord } from './prices.ts'

type Maybe = number | null

/** 沒有成交價的日子，四個價格都是 null */
export type PriceCells = [open: Maybe, high: Maybe, low: Maybe, close: Maybe, volume: number, change: number]
export type ValuationCells = [per: Maybe, pbr: Maybe, dividendYield: number]
/** 單位是千元 */
export type RevenueCells = [revenue: number, lastYear: Maybe]
/** 從年初累計到該季 */
export type EpsCells = [cumulative: number]

export interface StockFile {
  prices: [date: string, ...PriceCells][]
  valuations: [date: string, ...ValuationCells][]
  revenue: [month: string, ...RevenueCells][]
  eps: [quarter: string, ...EpsCells][]
}

export const storedPrices = ({ prices }: StockFile): PriceRecord[] =>
  prices.map(([date, open, high, low, close, volume, change]) => ({
    date,
    open: open ?? 0,
    high: high ?? 0,
    low: low ?? 0,
    close: close ?? 0,
    volume,
    change,
  }))

export const storedValuations = ({ valuations }: StockFile): Valuation[] =>
  valuations.map(([date, per, pbr, dividendYield]) => ({ date, per, pbr, dividendYield }))

export const storedRevenue = ({ revenue }: StockFile): MonthlyRevenue[] =>
  revenue.map(([month, thousands, lastYear]) => ({
    month,
    revenue: thousands * 1000,
    ...(lastYear !== null && { previous: lastYear * 1000 }),
  }))

const QUARTER_ENDS = ['03-31', '06-30', '09-30', '12-31']

/** 累計 EPS 和前一季相減，得到單季 EPS。缺前一季時算不出來，略過該季。 */
export function storedEps({ eps }: StockFile): QuarterlyEps[] {
  const cumulative = new Map(eps)
  return eps.flatMap(([quarter, value]) => {
    const year = quarter.slice(0, 4)
    const index = Number(quarter.slice(5))
    const before = index === 1 ? 0 : cumulative.get(`${year}Q${index - 1}`)
    if (before === undefined) return []
    // 避免 0.63 - 0.21 這類小數誤差
    const single = Math.round((value - before) * 100) / 100
    return [{ date: `${year}-${QUARTER_ENDS[index - 1]}`, eps: single }]
  })
}
