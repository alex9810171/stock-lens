// 存在專案 history 資料夾的 FinMind 歷史資料：一檔股票一個檔，由 scripts/save-history.ts 產生。
// FinMind 的條款不允許對外散布，所以只在本機使用，不提交到 git，也不會進到公開版。
// 為了縮小檔案，每筆資料用陣列存放。這裡定義欄位順序，並轉成程式使用的格式。
import type { EpsRecord, MonthlyRevenue, Valuation } from './fundamentals.ts'
import type { InstitutionalDay } from './institutional.ts'
import type { PriceRecord } from './prices.ts'

type Maybe = number | null

export interface HistoryFile {
  /** 沒有成交價的日子，四個價格都是 0 */
  prices: [
    date: string,
    open: number,
    high: number,
    low: number,
    close: number,
    volume: number,
    change: number,
  ][]
  valuations: [date: string, per: Maybe, pbr: Maybe, dividendYield: number][]
  /** 單位是元 */
  revenue: [month: string, revenue: number][]
  /** 單季 */
  eps: [date: string, eps: Maybe][]
  /** 買賣超，單位是股 */
  institutional: [date: string, foreign: number, trust: number, dealer: number][]
}

/** 一檔股票從 FinMind 取得的所有資料 */
export interface HistoryRows {
  prices: PriceRecord[]
  valuations: Valuation[]
  revenue: MonthlyRevenue[]
  eps: EpsRecord[]
  institutional: InstitutionalDay[]
}

export const toHistoryFile = (rows: HistoryRows): HistoryFile => ({
  prices: rows.prices.map((row) => [
    row.date,
    row.open,
    row.high,
    row.low,
    row.close,
    row.volume,
    row.change,
  ]),
  valuations: rows.valuations.map((row) => [row.date, row.per, row.pbr, row.dividendYield]),
  revenue: rows.revenue.map((row) => [row.month, row.revenue]),
  eps: rows.eps.map((row) => [row.date, row.eps ?? null]),
  institutional: rows.institutional.map((row) => [row.date, row.foreign, row.trust, row.dealer]),
})

export const savedPrices = ({ prices }: HistoryFile): PriceRecord[] =>
  prices.map(([date, open, high, low, close, volume, change]) => ({
    date,
    open,
    high,
    low,
    close,
    volume,
    change,
  }))

export const savedValuations = ({ valuations }: HistoryFile): Valuation[] =>
  valuations.map(([date, per, pbr, dividendYield]) => ({ date, per, pbr, dividendYield }))

export const savedRevenue = ({ revenue }: HistoryFile): MonthlyRevenue[] =>
  revenue.map(([month, amount]) => ({ month, revenue: amount }))

export const savedEps = ({ eps }: HistoryFile): EpsRecord[] =>
  eps.flatMap(([date, value]) => (value === null ? [] : [{ date, eps: value }]))

export const savedInstitutional = ({ institutional }: HistoryFile): InstitutionalDay[] =>
  institutional.map(([date, foreign, trust, dealer]) => ({
    date,
    foreign,
    trust,
    dealer,
    total: foreign + trust + dealer,
  }))
