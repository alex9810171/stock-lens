// 決定每種資料從哪裡來：累積的證交所開放資料，或只在本機使用的 FinMind。
// 畫面和「問 AI」都從這裡載入，不直接使用任何一個來源。
import {
  fetchInstitutional,
  fetchMonthlyRevenue,
  fetchPrices,
  fetchQuarterlyEps,
  fetchValuations,
} from './finmind.ts'
import {
  toQuarterlyEps,
  type EpsRecord,
  type MonthlyRevenue,
  type QuarterlyEps,
  type Valuation,
} from './fundamentals.ts'
import type { InstitutionalDay } from './institutional.ts'
import { toDailyPrices, type DailyPrice, type PriceRecord } from './prices.ts'
import { USES_FINMIND } from './source.ts'
import {
  storedEps,
  storedPrices,
  storedRevenue,
  storedValuations,
  type StockFile,
} from './stockFile.ts'
import { loadStockFile } from './twse.ts'

export interface Loaded<T> {
  rows: T[]
  /** 資料不完整時的說明 */
  notice?: string
}

/**
 * 載入一檔股票從某一天起的資料。
 * withHistory 為 false 時只用累積的資料，不花 FinMind 的查詢次數；這時若沒有累積的資料，回傳 null。
 */
export type Loader<T> = (
  code: string,
  startDate: string,
  withHistory: boolean,
) => Promise<Loaded<T> | null>

export interface Source<T> {
  /** 從累積的檔案取出資料。沒有開放資料的項目省略。 */
  stored?: (file: StockFile) => T[]
  finmind: (code: string, startDate: string) => Promise<T[]>
  /** 每筆資料的日期或月份 */
  periodOf: (row: T) => string
}

/** 兩邊都有的日期採用 FinMind，累積的資料補上 FinMind 沒有的日期和欄位（例如去年同月營收） */
export function mergeRows<T>(history: T[], stored: T[], periodOf: (row: T) => string): T[] {
  const rows = new Map(stored.map((row) => [periodOf(row), row]))
  for (const row of history) rows.set(periodOf(row), { ...rows.get(periodOf(row)), ...row })
  return [...rows].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => row)
}

export async function loadRows<T>(
  { stored, finmind, periodOf }: Source<T>,
  file: StockFile | null,
  [code, startDate, withHistory]: Parameters<Loader<T>>,
  usesFinmind = USES_FINMIND,
): Promise<Loaded<T> | null> {
  const kept = file && stored
    ? stored(file).filter((row) => periodOf(row) >= startDate.slice(0, periodOf(row).length))
    : null
  if (!usesFinmind) return { rows: kept ?? [] }
  if (!withHistory) return kept && { rows: kept }
  try {
    return { rows: mergeRows(await finmind(code, startDate), kept ?? [], periodOf) }
  } catch (error) {
    if (!kept?.length) throw error
    const reason = error instanceof Error ? error.message : 'FinMind 載入失敗。'
    return { rows: kept, notice: `${reason}目前只顯示 ${periodOf(kept[0]!)} 起累積的資料。` }
  }
}

const createLoader =
  <T>(source: Source<T>): Loader<T> =>
  async (...request) => {
    const file = loadStockFile(request[0])
    // 本機還有 FinMind 可以用，累積的檔案載入失敗時不必停下來
    return loadRows(source, await (USES_FINMIND ? file.catch(() => null) : file), request)
  }

const loadPriceRecords = createLoader<PriceRecord>({
  stored: storedPrices,
  finmind: fetchPrices,
  periodOf: (row) => row.date,
})

// 合併完才判斷漲跌，因為需要前一個交易日的收盤價
export const loadPrices: Loader<DailyPrice> = async (...request) => {
  const loaded = await loadPriceRecords(...request)
  return loaded && { ...loaded, rows: toDailyPrices(loaded.rows) }
}

export const loadValuations = createLoader<Valuation>({
  stored: storedValuations,
  finmind: fetchValuations,
  periodOf: (row) => row.date,
})

export const loadRevenue = createLoader<MonthlyRevenue>({
  stored: storedRevenue,
  finmind: fetchMonthlyRevenue,
  periodOf: (row) => row.month,
})

const loadEpsRecords = createLoader<EpsRecord>({
  stored: storedEps,
  finmind: fetchQuarterlyEps,
  periodOf: (row) => row.date,
})

// 合併完才計算單季，因為累計要減去前幾季
export const loadEps: Loader<QuarterlyEps> = async (...request) => {
  const loaded = await loadEpsRecords(...request)
  return loaded && { ...loaded, rows: toQuarterlyEps(loaded.rows) }
}

/** 證交所沒有開放這項資料，所以公開的網站不提供 */
export const loadInstitutional = createLoader<InstitutionalDay>({
  finmind: fetchInstitutional,
  periodOf: (row) => row.date,
})
