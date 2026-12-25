// 累積的證交所開放資料，網站讀取的格式：一檔股票一個檔，由 scripts/build-stock-files.ts 產生。
// 為了縮小檔案，每筆資料用陣列存放。這裡定義欄位順序，並轉成程式使用的格式。
import type { EpsRecord, MonthlyRevenue, Valuation } from './fundamentals.ts'
import type { InstitutionalDay } from './institutional.ts'
import type { PriceRecord } from './prices.ts'

type Maybe = number | null

/** 沒有成交價的日子，四個價格都是 null */
export type PriceCells = [
  open: Maybe,
  high: Maybe,
  low: Maybe,
  close: Maybe,
  volume: number,
  change: number,
  /** 成交金額。2026-12-25 之前存的資料沒有 */
  amount?: number,
]
export type ValuationCells = [per: Maybe, pbr: Maybe, dividendYield: number]
/** 單位是千元 */
export type RevenueCells = [revenue: number, lastYear: Maybe]
/** 從年初累計到該季 */
export type EpsCells = [cumulative: number]
/** 買賣超股數。只有上櫃股票有開放資料 */
export type InstitutionalCells = [foreign: number, trust: number, dealer: number]

export interface StockFile {
  prices: [date: string, ...PriceCells][]
  valuations: [date: string, ...ValuationCells][]
  revenue: [month: string, ...RevenueCells][]
  eps: [quarter: string, ...EpsCells][]
  institutional?: [date: string, ...InstitutionalCells][]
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

export const storedInstitutional = ({ institutional = [] }: StockFile): InstitutionalDay[] =>
  institutional.map(([date, foreign, trust, dealer]) => ({
    date,
    foreign,
    trust,
    dealer,
    total: foreign + trust + dealer,
  }))

const QUARTER_ENDS = ['03-31', '06-30', '09-30', '12-31']

export const storedEps = ({ eps }: StockFile): EpsRecord[] =>
  eps.map(([quarter, cumulative]) => ({
    date: `${quarter.slice(0, 4)}-${QUARTER_ENDS[Number(quarter.slice(5)) - 1]}`,
    cumulative,
  }))
