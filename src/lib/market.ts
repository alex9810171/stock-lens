// 決定每種資料從哪裡來：累積的證交所開放資料、FinMind 的即時查詢，或只在本機使用的已存檔歷史資料。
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
import {
  savedEps,
  savedInstitutional,
  savedPrices,
  savedRevenue,
  savedValuations,
  type HistoryFile,
} from './historyFile.ts'
import type { InstitutionalDay } from './institutional.ts'
import { toDailyPrices, type DailyPrice, type PriceRecord } from './prices.ts'
import { IS_LOCAL, USES_FINMIND } from './source.ts'
import {
  storedEps,
  storedPrices,
  storedRevenue,
  storedValuations,
  type StockFile,
} from './stockFile.ts'
import { loadHistoryFile, loadStockFile } from './twse.ts'

export interface Loaded<T> {
  rows: T[]
  /** 資料不完整時的說明 */
  notice?: string
}

/**
 * 載入一檔股票從某一天起的資料。
 * withHistory 為 false 時只用專案裡的檔案，不花 FinMind 的查詢次數；這時若沒有累積的資料，回傳 null。
 */
export type Loader<T> = (
  code: string,
  startDate: string,
  withHistory: boolean,
) => Promise<Loaded<T> | null>

export interface Source<T> {
  /** 從累積的檔案取出資料。沒有開放資料的項目省略。 */
  stored?: (file: StockFile) => T[]
  /** 從已存檔的歷史資料取出 */
  saved: (file: HistoryFile) => T[]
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

/** 存在專案裡的兩種檔案，沒有檔案時是 null */
export interface LocalFiles {
  twse: StockFile | null
  history: HistoryFile | null
}

export async function loadRows<T>(
  { stored, saved, finmind, periodOf }: Source<T>,
  { twse, history }: LocalFiles,
  [code, startDate, withHistory]: Parameters<Loader<T>>,
  usesFinmind = USES_FINMIND,
): Promise<Loaded<T> | null> {
  const inRange = (rows: T[]) =>
    rows.filter((row) => periodOf(row) >= startDate.slice(0, periodOf(row).length))
  const kept = twse && stored ? inRange(stored(twse)) : null
  if (!usesFinmind) return { rows: kept ?? [] }

  const past = history ? inRange(saved(history)) : []
  const local = mergeRows(past, kept ?? [], periodOf)
  if (!withHistory) return kept && { rows: local }

  // 已存檔的部分不必再查，只查最後一筆之後的新資料。月份補成該月一日
  const lastSaved = past.at(-1)
  const from = lastSaved ? periodOf(lastSaved).padEnd(10, '-01') : startDate
  try {
    return { rows: mergeRows(await finmind(code, from), local, periodOf) }
  } catch (error) {
    if (local.length === 0) throw error
    const reason = error instanceof Error ? error.message : 'FinMind 載入失敗。'
    const range = lastSaved
      ? `目前顯示已存檔的資料，最新到 ${periodOf(local.at(-1)!)}。`
      : `目前只顯示 ${periodOf(local[0]!)} 起累積的資料。`
    return { rows: local, notice: reason + range }
  }
}

const createLoader =
  <T>(source: Source<T>): Loader<T> =>
  async (...request) => {
    if (!USES_FINMIND) {
      return loadRows(source, { twse: await loadStockFile(request[0]), history: null }, request)
    }
    // 還有 FinMind 可以用，檔案載入失敗時不必停下來
    const [twse, history] = await Promise.all([
      loadStockFile(request[0]).catch(() => null),
      IS_LOCAL ? loadHistoryFile(request[0]).catch(() => null) : null,
    ])
    return loadRows(source, { twse, history }, request)
  }

const loadPriceRecords = createLoader<PriceRecord>({
  stored: storedPrices,
  saved: savedPrices,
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
  saved: savedValuations,
  finmind: fetchValuations,
  periodOf: (row) => row.date,
})

export const loadRevenue = createLoader<MonthlyRevenue>({
  stored: storedRevenue,
  saved: savedRevenue,
  finmind: fetchMonthlyRevenue,
  periodOf: (row) => row.month,
})

const loadEpsRecords = createLoader<EpsRecord>({
  stored: storedEps,
  saved: savedEps,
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
  saved: savedInstitutional,
  finmind: fetchInstitutional,
  periodOf: (row) => row.date,
})
