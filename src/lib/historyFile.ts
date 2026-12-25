// 存在專案 history 資料夾的 FinMind 歷史資料：一檔股票一個檔，由 scripts/save-history.ts 產生。
// FinMind 的條款不允許對外散布，所以只在本機使用，不提交到 git，也不會進到公開版。
// 為了縮小檔案，每筆資料用陣列存放。這裡定義欄位順序，並轉成程式使用的格式。
import { toDividendKind, type DividendRecord, type SplitRecord } from './dividends.ts'
import type { EpsRecord, MonthlyRevenue, Valuation } from './fundamentals.ts'
import type { InstitutionalDay } from './institutional.ts'
import type { PriceRecord } from './prices.ts'
import type { IncomeStatement } from './statements.ts'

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
  /** 除權息紀錄。2026-12-25 之前存的檔案沒有這一項，save-history 會補上 */
  dividends?: [
    date: string,
    kind: DividendRecord['kind'],
    before: number,
    after: number,
    value: number,
  ][]
  /** 單季損益表，單位是元。和 dividends 一樣是後來加的 */
  statements?: [
    date: string,
    revenue: Maybe,
    grossProfit: Maybe,
    operatingIncome: Maybe,
    preTaxIncome: Maybe,
    netIncome: Maybe,
    parentIncome: Maybe,
  ][]
  /** 減資前後的價格。只有股價出現無法解釋的停牌跳動時才查詢，其他股票是空的 */
  reductions?: [date: string, before: number, after: number][]
}

/** 一檔股票從 FinMind 取得的所有資料 */
export interface HistoryRows {
  prices: PriceRecord[]
  valuations: Valuation[]
  revenue: MonthlyRevenue[]
  eps: EpsRecord[]
  institutional: InstitutionalDay[]
  dividends: DividendRecord[]
  statements: IncomeStatement[]
  reductions: SplitRecord[]
}

export const toHistoryFile = (rows: HistoryRows): Required<HistoryFile> => ({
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
  eps: toEpsCells(rows.eps),
  institutional: rows.institutional.map((row) => [row.date, row.foreign, row.trust, row.dealer]),
  dividends: toDividendCells(rows.dividends),
  statements: toStatementCells(rows.statements),
  reductions: toReductionCells(rows.reductions),
})

export const toReductionCells = (rows: SplitRecord[]): Required<HistoryFile>['reductions'] =>
  rows.map((row) => [row.date, row.before, row.after])

export const toEpsCells = (rows: EpsRecord[]): HistoryFile['eps'] =>
  rows.map((row) => [row.date, row.eps ?? null])

export const toDividendCells = (rows: DividendRecord[]): Required<HistoryFile>['dividends'] =>
  rows.map((row) => [row.date, row.kind, row.before, row.after, row.value])

export const toStatementCells = (rows: IncomeStatement[]): Required<HistoryFile>['statements'] =>
  rows.map((row) => [
    row.date,
    row.revenue,
    row.grossProfit,
    row.operatingIncome,
    row.preTaxIncome,
    row.netIncome,
    row.parentIncome,
  ])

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

export const savedDividends = ({ dividends = [] }: HistoryFile): DividendRecord[] =>
  dividends.map(([date, kind, before, after, value]) => ({
    date,
    // 2026-12-25 下午以前存的檔案，直接存了來源的寫法
    kind: toDividendKind(kind),
    before,
    after,
    value,
  }))

export const savedReductions = ({ reductions = [] }: HistoryFile): SplitRecord[] =>
  reductions.map(([date, before, after]) => ({ date, before, after, isReduction: true }))

export const savedStatements = ({ statements = [] }: HistoryFile): IncomeStatement[] =>
  statements.map(
    ([date, revenue, grossProfit, operatingIncome, preTaxIncome, netIncome, parentIncome]) => ({
      date,
      revenue,
      grossProfit,
      operatingIncome,
      preTaxIncome,
      netIncome,
      parentIncome,
    }),
  )
