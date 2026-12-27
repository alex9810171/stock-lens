// 本機資料服務的核心：向 FinMind 查詢，並把結果存在 local/finmind，相同的資料不重複查詢。
// 只處理下面列出的資料種類。查詢失敗時改用已存檔的資料，並附上原因。
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MARKET_INDEXES, SECTOR_CODES } from '../src/lib/marketIndexes.ts'
import type { Usage } from './finmind-usage.ts'
import { toText, writeSafely } from './store.ts'

const API = 'https://api.finmindtrade.com/api/v4/data'
const MINUTE = 60_000
const HOUR = 60 * MINUTE

export const CACHE_FOLDER = fileURLToPath(new URL('../local/finmind', import.meta.url))

interface Rule {
  /** 每日資料：該市場的時區，以及當天幾點以後應該有新資料。省略時只看 hours */
  daily?: { timeZone: string; hour: number }
  /** 檢查過以後，多久內不再查詢 */
  hours: number
  /** 一律從這一天查起。查完整歷史和查幾天都算 1 次 */
  start?: string
  /** 整個市場一份，沒有股票代號 */
  wholeMarket?: boolean
}

const TAIPEI = 'Asia/Taipei'
const NEW_YORK = 'America/New_York'

/** 允許查詢的資料種類，其他一律拒絕 */
export const RULES: Record<string, Rule> = {
  TaiwanStockPrice: { daily: { timeZone: TAIPEI, hour: 18 }, hours: 2 },
  TaiwanStockPER: { daily: { timeZone: TAIPEI, hour: 19 }, hours: 3 },
  TaiwanStockInstitutionalInvestorsBuySell: { daily: { timeZone: TAIPEI, hour: 21 }, hours: 3 },
  TaiwanStockMarginPurchaseShortSale: { daily: { timeZone: TAIPEI, hour: 22 }, hours: 3 },
  TaiwanStockMonthRevenue: { hours: 12 },
  TaiwanStockFinancialStatements: { hours: 24 },
  TaiwanStockBalanceSheet: { hours: 24 },
  TaiwanStockDividendResult: { hours: 24, start: '1990-01-01' },
  TaiwanStockSplitPrice: { hours: 24, start: '1990-01-01', wholeMarket: true },
  TaiwanStockCapitalReductionReferencePrice: { hours: 24 * 7, start: '1990-01-01' },
  TaiwanExchangeRate: { daily: { timeZone: TAIPEI, hour: 17 }, hours: 6, start: '2005-01-01' },
  USStockPrice: { daily: { timeZone: NEW_YORK, hour: 21 }, hours: 3, start: '1980-01-01' },
  USStockInfo: { hours: 24 * 7, wholeMarket: true },
}

/** 台股大盤和類股指數的代號有小寫字母，而且比較長 */
const INDEX_CODES = new Set([
  ...MARKET_INDEXES.flatMap(({ code, market }) => (market ? code : [])),
  ...Object.values(SECTOR_CODES),
])

type Row = Record<string, unknown> & { date: string }

interface CacheFile {
  /** 從哪一天查起。需要更早的資料時要重新查詢 */
  start: string
  checkedAt: number
  rows: Row[]
}

export interface CachedRows {
  rows: Row[]
  /** 查詢失敗，顯示的是之前存檔的資料 */
  problem?: string
}

/** 沒有資料可以顯示，訊息會直接給使用者看 */
export class ServiceError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface Tools {
  folder: string
  usage: Pick<Usage, 'waitTime' | 'record' | 'block'>
  fetch?: (url: string) => Promise<Response>
  now?: () => number
}

/** 某個時區的日期和小時 */
function localTime(timeZone: string, time: number) {
  const text = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(time)
  return { date: text.slice(0, 10), hour: Number(text.slice(11, 13)) }
}

const addDays = (date: string, days: number) => {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

/** 目前應該已經有資料的最後一個平日。不考慮假日，假日由 hours 限制查詢頻率 */
export function expectedDate({ timeZone, hour }: NonNullable<Rule['daily']>, time: number): string {
  const local = localTime(timeZone, time)
  let date = local.hour >= hour ? local.date : addDays(local.date, -1)
  while ([0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) date = addDays(date, -1)
  return date
}

const nearlyEqual = (a: unknown, b: unknown) =>
  typeof a !== 'number' || typeof b !== 'number' || Math.abs(a - b) <= Math.abs(b) * 1e-4 + 1e-6

/**
 * 美股除息或分割後，過去的還原價和收盤價會整段重算。
 * 重疊的日期只要有一筆不同，就不能接在舊資料後面。
 */
export function isRestated(old: Row[], fresh: Row[]): boolean {
  const known = new Map(old.map((row) => [row.date, row]))
  return fresh.some((row) => {
    const before = known.get(row.date)
    return (
      before !== undefined &&
      !(nearlyEqual(row.Close, before.Close) && nearlyEqual(row.Adj_Close, before.Adj_Close))
    )
  })
}

/** Windows 不能用裝置名稱當檔名，但 PRN 是真的美股代號，所以加上底線 */
const fileName = (id: string) =>
  /^(CON|PRN|AUX|NUL|COM\d|LPT\d)$/.test(id) ? `${id}_` : id || 'all'

export function createFinmindCache({ folder, usage, fetch = globalThis.fetch, now = Date.now }: Tools) {
  // 同時要求相同的資料時，只查詢一次
  const running = new Map<string, Promise<CachedRows>>()

  async function query(dataset: string, id: string, start: string): Promise<Row[]> {
    const wait = usage.waitTime()
    if (wait > 0) {
      const minutes = Math.ceil(wait / MINUTE)
      throw new ServiceError(429, `FinMind 這小時的查詢次數已用完，約 ${minutes} 分鐘後恢復。`)
    }
    usage.record()
    const params = new URLSearchParams({ dataset, ...(id && { data_id: id }), start_date: start })
    const response = await fetch(`${API}?${params}`).catch((error: unknown) => {
      throw new ServiceError(502, `連不到 FinMind，請檢查網路連線。${String(error).slice(0, 80)}`)
    })
    if (response.status === 402 || response.status === 403) {
      usage.block()
      const reason = response.status === 402 ? '這小時的查詢次數已用完' : '暫時限制這個網路的查詢'
      throw new ServiceError(429, `FinMind ${reason}，約 30 分鐘後恢復。`)
    }
    if (!response.ok) throw new ServiceError(502, `FinMind 回應錯誤（HTTP ${response.status}）。`)
    const body = (await response.json().catch(() => ({}))) as { data?: unknown }
    if (!Array.isArray(body.data)) throw new ServiceError(502, 'FinMind 回傳的資料格式不正確。')
    return body.data as Row[]
  }

  function isFresh(rule: Rule, { rows, checkedAt }: CacheFile): boolean {
    if (now() - checkedAt < rule.hours * HOUR) return true
    const latest = rows.at(-1)?.date
    return rule.daily !== undefined && latest !== undefined && latest >= expectedDate(rule.daily, now())
  }

  /** 從最後幾天接著查。歷史被改過的話，重新查詢整段 */
  async function update(dataset: string, id: string, old: CacheFile): Promise<Row[]> {
    const last = old.rows.at(-1)?.date
    if (!last || RULES[dataset]!.wholeMarket) return query(dataset, id, old.start)
    const from = dataset === 'USStockPrice' ? addDays(last, -10) : last
    const fresh = await query(dataset, id, from > old.start ? from : old.start)
    if (fresh.length === 0) return old.rows
    if (dataset === 'USStockPrice' && isRestated(old.rows, fresh)) return query(dataset, id, old.start)
    return [...old.rows.filter((row) => row.date < fresh[0]!.date), ...fresh]
  }

  async function load(dataset: string, id: string, startDate: string): Promise<CachedRows> {
    const rule = RULES[dataset]!
    const file = join(folder, dataset, `${fileName(id)}.json`)
    const cached = await readFile(file, 'utf8')
      .then((text) => JSON.parse(text) as CacheFile)
      .catch(() => null)
    const inRange = (rows: Row[]) =>
      rule.wholeMarket ? rows : rows.filter((row) => row.date >= startDate)

    const covers = cached !== null && cached.start <= startDate
    if (covers && isFresh(rule, cached)) return { rows: inRange(cached.rows) }
    try {
      const start = covers ? cached.start : startDate
      const rows = covers ? await update(dataset, id, cached) : await query(dataset, id, start)
      await mkdir(join(folder, dataset), { recursive: true })
      const saved: CacheFile = { start, checkedAt: now(), rows }
      await writeSafely(file, toText(saved))
      return { rows: inRange(rows) }
    } catch (error) {
      if (!cached) throw error
      const reason = error instanceof Error ? error.message : String(error)
      return { rows: inRange(cached.rows), problem: reason }
    }
  }

  return async function read(dataset: string, id: string, startDate: string): Promise<CachedRows> {
    const rule = RULES[dataset]
    if (!rule) throw new ServiceError(400, `不支援的資料種類：${dataset}`)
    const isIndex = dataset === 'TaiwanStockPrice' && INDEX_CODES.has(id)
    if (rule.wholeMarket ? id !== '' : !isIndex && !/^[\^A-Z0-9][A-Z0-9.\-]{0,14}$/.test(id)) {
      throw new ServiceError(400, `代號格式不正確：${id}`)
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) throw new ServiceError(400, '日期格式不正確')
    // 有固定起始日的資料，不論要多長都查一樣的範圍，存檔才能共用
    const from = rule.start && startDate < rule.start ? rule.start : startDate
    const key = `${dataset}/${id}`
    const previous = running.get(key)
    if (previous) await previous.catch(() => null)
    const start = rule.start ?? startDate
    const task = load(dataset, id, start)
    running.set(key, task)
    try {
      const { rows, problem } = await task
      const wanted = rule.wholeMarket ? rows : rows.filter((row) => row.date >= from)
      return { rows: wanted, ...(problem && { problem }) }
    } finally {
      if (running.get(key) === task) running.delete(key)
    }
  }
}
