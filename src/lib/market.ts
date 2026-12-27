// 決定每種資料從哪裡來：累積的證交所開放資料、FinMind 的即時查詢，或只在本機使用的已存檔歷史資料。
// 畫面和「問 AI」都從這裡載入，不直接使用任何一個來源。
import { ReportedError } from './dataStatus.ts'
import { createCache } from './cache.ts'
import { daysBefore, monthsBefore, todayInTaipei } from './dates.ts'
import {
  inferUsDividends,
  toSplitAdjusted,
  toSplitAdjustedDividends,
  unexplainedHalts,
  withAdjustedCloses,
  type DividendRecord,
  type SplitRecord,
} from './dividends.ts'
import {
  fetchBalanceSheets,
  fetchDividends,
  fetchIndexPrices,
  fetchInstitutional,
  fetchMargin,
  fetchMonthlyRevenue,
  fetchPrices,
  fetchQuarterlyEps,
  fetchRates,
  fetchReductions,
  fetchSplits,
  fetchStatements,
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
  savedDividends,
  savedEps,
  savedInstitutional,
  savedPrices,
  savedReductions,
  savedRevenue,
  savedStatements,
  savedValuations,
  type HistoryFile,
} from './historyFile.ts'
import { HISTORY_MONTHS } from './history.ts'
import type { InstitutionalDay } from './institutional.ts'
import { loadUsFundamentals, loadUsModule } from './localOnly.ts'
import type { MarginDay } from './margin.ts'
import { loadMarketFile } from './marketFile.ts'
import { MARKET_INDEXES } from './marketIndexes.ts'
import { isUsCode } from './markets.ts'
import { markEmerging, toDailyPrices, type DailyPrice, type PriceRecord } from './prices.ts'
import { IS_LOCAL, IS_OPEN_PUBLIC, USES_FINMIND } from './source.ts'
import { toFinancials, type FinancialQuarter } from './statements.ts'
import {
  storedEps,
  storedInstitutional,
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
  /** 開放資料每個交易日都有。存檔加上累積的資料沒有缺少任何一天時，不必再查詢 */
  isDaily?: boolean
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

/** 存檔之後的每個交易日，累積的資料都有了 */
function isUpToDate(lastSaved: string, dates: Set<string>, tradingDays: string[]): boolean {
  const [first] = tradingDays
  // 交易日清單要從存檔之前開始，才知道中間有沒有缺
  return (
    first !== undefined &&
    first <= lastSaved &&
    tradingDays.every((day) => day <= lastSaved || dates.has(day))
  )
}

export async function loadRows<T>(
  { stored, saved, finmind, periodOf, isDaily }: Source<T>,
  { twse, history }: LocalFiles,
  [code, startDate, withHistory]: Parameters<Loader<T>>,
  usesFinmind = USES_FINMIND,
  tradingDays: string[] = [],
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
  if (isDaily && lastSaved && isUpToDate(from, new Set(local.map(periodOf)), tradingDays)) {
    return { rows: local }
  }
  try {
    return { rows: mergeRows(await finmind(code, from), local, periodOf) }
  } catch (error) {
    if (local.length === 0) throw error
    if (error instanceof ReportedError) return { rows: local }
    const reason = error instanceof Error ? error.message : 'FinMind 載入失敗。'
    const range = lastSaved
      ? `目前顯示已存檔的資料，最新到 ${periodOf(local.at(-1)!)}。`
      : `目前只顯示 ${periodOf(local[0]!)} 起累積的資料。`
    return { rows: local, notice: reason + range }
  }
}

/** 大盤有收盤價的日子就是交易日，上市和上櫃相同 */
const loadTradingDays = () =>
  loadMarketFile()
    .then(({ twse }) => twse.map(([date]) => date))
    .catch((): string[] => [])

const createLoader =
  <T>(source: Source<T>, usesFinmind = USES_FINMIND): Loader<T> =>
  async (...request) => {
    if (!usesFinmind) {
      const twse = await loadStockFile(request[0])
      return loadRows(source, { twse, history: null }, request, false)
    }
    // 還有 FinMind 可以用，檔案載入失敗時不必停下來
    const [twse, history, tradingDays] = await Promise.all([
      loadStockFile(request[0]).catch(() => null),
      IS_LOCAL ? loadHistoryFile(request[0]).catch(() => null) : null,
      source.isDaily && IS_LOCAL ? loadTradingDays() : [],
    ])
    return loadRows(source, { twse, history }, request, true, tradingDays)
  }

const loadPriceRecords = createLoader<PriceRecord>({
  isDaily: true,
  stored: storedPrices,
  saved: savedPrices,
  finmind: fetchPrices,
  periodOf: (row) => row.date,
})

/** 美股只有 FinMind 一個來源 */
async function loadUsPrices(code: string, startDate: string): Promise<Loaded<DailyPrice>> {
  if (!USES_FINMIND) return { rows: [] }
  const { fetchUsPrices } = await loadUsModule()
  return { rows: toDailyPrices(await fetchUsPrices(code, startDate)) }
}

const publicSplits = createCache<SplitRecord[] | null>()
/**
 * 公開版的股價和股利都換算成分割後的單位，和本機版不同。
 * 查不到分割紀錄時記住 null，兩者才會一起維持原本的單位。
 */
const loadPublicSplits = (code: string): Promise<SplitRecord[] | null> =>
  publicSplits(code, () => fetchSplits(code).catch(() => null))

// 合併完才判斷漲跌，因為需要前一個交易日的收盤價
export const loadPrices: Loader<DailyPrice> = async (...request) => {
  const [code, startDate] = request
  if (isUsCode(code)) return loadUsPrices(code, startDate)
  // 公開版直接顯示換算過的股價。查不到分割紀錄時維持原價，畫面下方的說明會跟著改變
  const [loaded, splits] = await Promise.all([
    loadPriceRecords(...request),
    IS_OPEN_PUBLIC && request[2] ? loadPublicSplits(code) : null,
  ])
  if (!loaded) return null
  const rows = markEmerging(toDailyPrices(loaded.rows))
  return { ...loaded, rows: splits ? toSplitAdjusted(rows, splits) : rows }
}

/** 開放資料的大盤指數，沒有成交金額。來源沒有漲跌，用前一天的收盤價計算 */
const loadStoredIndex = async (market: 'twse' | 'tpex'): Promise<PriceRecord[]> =>
  (await loadMarketFile())[market].map(([date, open, high, low, close], index, days) => ({
    date,
    open,
    high,
    low,
    close,
    volume: 0,
    change: index === 0 ? 0 : close - days[index - 1]![4],
  }))

/**
 * 首頁的指數、匯率和類股指數，code 是 marketIndexes.ts 裡的代號。
 * 台股大盤有累積的開放資料，其他只在本機版提供。台股的 volume 是成交金額。
 */
export const loadIndexPrices: Loader<DailyPrice> = async (code, startDate) => {
  const market = MARKET_INDEXES.find((index) => index.code === code)?.market
  if (!IS_LOCAL) return { rows: market ? toDailyPrices(await loadStoredIndex(market)) : [] }
  if (code === 'USD') {
    const points = await fetchRates(startDate)
    const records = points.map(({ date, rate }, index) => ({
      date,
      open: rate,
      high: rate,
      low: rate,
      close: rate,
      volume: 0,
      change: index === 0 ? 0 : rate - points[index - 1]!.rate,
    }))
    return { rows: toDailyPrices(records) }
  }
  if (code.startsWith('^')) return loadUsPrices(code, startDate)
  if (!market) return { rows: toDailyPrices(await fetchIndexPrices(code, startDate)) }

  const stored = await loadStoredIndex(market).catch((): PriceRecord[] => [])
  try {
    const history = await fetchIndexPrices(code, startDate)
    return { rows: toDailyPrices(mergeRows(history, stored, (row) => row.date)) }
  } catch (error) {
    if (stored.length === 0) throw error
    // 查詢次數用完時，畫面上方已經有說明
    const reason = error instanceof Error && !(error instanceof ReportedError) ? error.message : ''
    const range = `目前只顯示 ${stored[0]!.date} 起累積的資料。`
    return { rows: toDailyPrices(stored), notice: reason + range }
  }
}

const loadTwValuations = createLoader<Valuation>({
  isDaily: true,
  stored: storedValuations,
  saved: savedValuations,
  finmind: fetchValuations,
  periodOf: (row) => row.date,
})

/** 美股沒有現成的本益比，用股價和當時已經公布的近四季 EPS 計算 */
export const loadValuations: Loader<Valuation> = async (...request) => {
  const [code, startDate] = request
  if (!isUsCode(code)) return loadTwValuations(...request)
  const [{ fetchUsEarnings, toUsValuations }, prices, dividends] = await Promise.all([
    loadUsFundamentals(),
    loadUsPrices(code, daysBefore(startDate, 366)),
    loadDividends(code, daysBefore(startDate, 366), true),
  ])
  const earnings = await fetchUsEarnings(code)
  return { rows: toUsValuations(prices.rows, earnings, dividends?.rows ?? [], startDate) }
}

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
  const [code, startDate] = request
  if (isUsCode(code)) {
    const earnings = await (await loadUsFundamentals()).fetchUsEarnings(code)
    return { rows: earnings.filter(({ date }) => date >= startDate).map(({ date, eps }) => ({ date, eps })) }
  }
  const loaded = await loadEpsRecords(...request)
  return loaded && { ...loaded, rows: toQuarterlyEps(loaded.rows) }
}

/** 存檔超過這麼多天就再查一次，避免漏掉除息日剛好平盤的情況 */
const DIVIDEND_CHECK_DAYS = 45

/**
 * 除權息紀錄。沒有打開 FinMind 的公開版沒有這項資料。
 * 台股存檔之後的日子，漲跌都有參考價就代表沒有除權息，不必花查詢次數。美股由還原價推算。
 */
export const loadDividends: Loader<DividendRecord> = async (code, startDate) => {
  if (!USES_FINMIND) return { rows: [] }
  if (isUsCode(code)) {
    const { rows } = await loadUsPrices(code, startDate)
    return { rows: inferUsDividends(rows) }
  }
  if (IS_OPEN_PUBLIC) {
    const [dividends, splits] = await Promise.all([fetchDividends(code, startDate), loadPublicSplits(code)])
    return { rows: splits ? toSplitAdjustedDividends(dividends, splits) : dividends }
  }
  const history = await loadHistoryFile(code).catch(() => null)
  if (!history?.dividends) return { rows: await fetchDividends(code, startDate) }

  const saved = savedDividends(history)
  const savedUntil = history.prices.at(-1)?.[0] ?? startDate
  const prices = await loadPrices(code, startDate, true)
  const mayHaveNew =
    savedUntil < daysBefore(todayInTaipei(), DIVIDEND_CHECK_DAYS) ||
    prices?.rows.some(({ date, change }) => date > savedUntil && change === null)
  if (!mayHaveNew) return { rows: saved }
  const newer = await fetchDividends(code, savedUntil).catch((): DividendRecord[] => [])
  return { rows: mergeRows(newer, saved, (row) => row.date) }
}

/**
 * 計算還原價要用的股票分割、面額變更和減資。美股的收盤價已經依分割調整，不需要。
 * 公開版的股價已經換算過分割，所以只列出減資。
 */
export const loadSplits: Loader<SplitRecord> = async (code, startDate) => {
  if (!USES_FINMIND || isUsCode(code)) return { rows: [] }
  if (IS_OPEN_PUBLIC && !(await loadPublicSplits(code))) throw new Error('查不到股票分割紀錄。')
  const [splits, history] = await Promise.all([
    IS_OPEN_PUBLIC ? [] : fetchSplits(code),
    IS_LOCAL ? loadHistoryFile(code).catch(() => null) : null,
  ])
  if (history?.reductions) return { rows: [...splits, ...savedReductions(history)] }
  const [prices, dividends] = await Promise.all([
    loadPrices(code, startDate, true),
    loadDividends(code, startDate, true),
  ])
  if (unexplainedHalts(prices?.rows ?? [], dividends?.rows ?? [], splits).length === 0) {
    return { rows: splits }
  }
  return { rows: [...splits, ...(await fetchReductions(code, startDate))] }
}

/** 融資融券。證交所和櫃買中心的開放資料只有最新一天，所以向 FinMind 查詢 */
export const loadMargin: Loader<MarginDay> = async (code, startDate) =>
  USES_FINMIND ? { rows: await fetchMargin(code, startDate) } : { rows: [] }

/** 損益表和資產負債表。存檔有損益表時，仍然要查詢之後的新一季 */
export const loadFinancials: Loader<FinancialQuarter> = async (code, startDate) => {
  if (!USES_FINMIND) return { rows: [] }
  if (isUsCode(code)) {
    if (!IS_LOCAL) return { rows: [] }
    const { fetchUsFinancials } = await loadUsFundamentals()
    return { rows: (await fetchUsFinancials(code)).filter(({ date }) => date >= startDate) }
  }
  const history = IS_LOCAL ? await loadHistoryFile(code).catch(() => null) : null
  const saved = history ? savedStatements(history).filter(({ date }) => date >= startDate) : []
  const [income, sheets] = await Promise.all([
    // 季報在季後 45 到 90 天公布，最新一季還不到 135 天就不會有更新的
    (saved.at(-1)?.date ?? '') > daysBefore(todayInTaipei(), 135)
      ? saved
      : fetchStatements(code, startDate).catch((error: unknown) => {
          if (saved.length === 0) throw error
          return saved
        }),
    fetchBalanceSheets(code, startDate),
  ])
  return { rows: toFinancials(income, sheets) }
}

export interface AdjustedPrices {
  /** 附上還原價，沒有股價時是空的 */
  prices: DailyPrice[]
  dividends: DividendRecord[]
  /** 台股的分割紀錄。美股的收盤價已經調整過，沒有列出 */
  splits: SplitRecord[]
  /** 除權息或分割紀錄載入失敗，這時沒有還原價 */
  incomplete?: boolean
}

const adjustedPrices = createCache<AdjustedPrices>(undefined, ({ incomplete }) => !incomplete)

/**
 * 股價、除權息和還原價一次載入，給 ETF 比較、自選股表格和投資組合使用。
 * 只需要最近幾個月時指定 months，比較快。
 */
export const loadAdjustedPrices = (
  code: string,
  months = HISTORY_MONTHS.prices,
): Promise<AdjustedPrices> =>
  adjustedPrices(`${code}/${months}`, async () => {
    const startDate = monthsBefore(todayInTaipei(), months)
    const [loaded, dividends, splits] = await Promise.all([
      loadPrices(code, startDate, true),
      loadDividends(code, startDate, true).catch(() => null),
      loadSplits(code, startDate, true).catch(() => null),
    ])
    const prices = loaded?.rows ?? []
    if (!dividends || !splits) return { prices, dividends: [], splits: [], incomplete: true }
    const records = dividends.rows
    return {
      prices: isUsCode(code) ? prices : withAdjustedCloses(prices, records, splits.rows),
      dividends: records,
      splits: splits.rows,
    }
  })

/**
 * 上櫃股票有開放資料。上市股票沒有，只在本機版提供。
 * 公開版即使打開 FinMind 的開關，也不查詢這一項。
 */
export const loadInstitutional = createLoader<InstitutionalDay>(
  {
    stored: storedInstitutional,
    saved: savedInstitutional,
    finmind: fetchInstitutional,
    periodOf: (row) => row.date,
  },
  IS_LOCAL,
)
