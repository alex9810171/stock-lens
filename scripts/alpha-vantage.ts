// 美股財報、EPS、除息日和 ETF 資料，來自 Alpha Vantage。只在本機版使用，key 由 env.ts 提供。
// 免費方案每天 25 次，所以查過的都存在 local/alphavantage，財報公布前不會改變的資料存比較久。
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ServiceError } from './finmind-cache.ts'
import { toText, writeSafely } from './store.ts'

const API = 'https://www.alphavantage.co/query'
const DAY = 24 * 3_600_000

export const US_DATA_FOLDER = fileURLToPath(new URL('../local/alphavantage', import.meta.url))

export const PER_DAY = 25
/** 官方要求每秒最多 1 次 */
const GAP = 1_300

/** 允許查詢的項目，以及幾天內不再查詢 */
const FUNCTIONS: Record<string, number> = {
  INCOME_STATEMENT: 7,
  BALANCE_SHEET: 7,
  EARNINGS: 2,
  DIVIDENDS: 3,
  ETF_PROFILE: 30,
}

interface CacheFile {
  checkedAt: number
  data: unknown
}

interface Usage {
  sent: number[]
  /** 官方回報次數用完時，在這之前不再查詢 */
  blockedUntil: number
}

export interface UsData {
  data: unknown
  /** 沒有更新成功，顯示的是之前存檔的資料 */
  problem?: string
}

interface Options {
  folder: string
  key: () => Promise<string | undefined>
  fetch?: typeof globalThis.fetch
  now?: () => number
  wait?: (ms: number) => Promise<unknown>
}

export function createUsData({
  folder,
  key,
  fetch = globalThis.fetch,
  now = Date.now,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: Options) {
  const usageFile = join(folder, 'usage.json')
  let queue: Promise<unknown> = Promise.resolve()

  const readJson = async <T>(file: string): Promise<T | null> =>
    readFile(file, 'utf8').then((text) => JSON.parse(text) as T).catch(() => null)

  async function readUsage(): Promise<Usage> {
    const { sent = [], blockedUntil = 0 } = (await readJson<Usage>(usageFile)) ?? {}
    return { sent: sent.filter((time) => time > now() - DAY), blockedUntil }
  }

  async function query(name: string, symbol: string): Promise<unknown> {
    const apikey = await key()
    if (!apikey) throw new ServiceError(404, '還沒有設定 Alpha Vantage 的 key。')
    const usage = await readUsage()
    if (usage.sent.length >= PER_DAY || usage.blockedUntil > now()) {
      throw new ServiceError(429, `美股資料今天的 ${PER_DAY} 次查詢用完了，明天會恢復。`)
    }
    const pause = (usage.sent.at(-1) ?? 0) + GAP - now()
    if (pause > 0) await wait(pause)
    await mkdir(folder, { recursive: true })
    const sent = [...usage.sent, now()]
    await writeSafely(usageFile, `${JSON.stringify({ ...usage, sent }, null, 1)}\n`)

    const params = new URLSearchParams({ function: name, symbol, apikey })
    const response = await fetch(`${API}?${params}`, { signal: AbortSignal.timeout(30_000) }).catch(() => null)
    if (!response?.ok) throw new ServiceError(502, 'Alpha Vantage 暫時沒有回應，請稍後再試。')
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>
    // 錯誤也是 HTTP 200，原因寫在這幾個欄位
    const message = body['Information'] ?? body['Note'] ?? body['Error Message']
    if (typeof message !== 'string') return body
    if (/apikey|api key/i.test(message) && /invalid|missing/i.test(message)) {
      throw new ServiceError(401, 'Alpha Vantage 的 key 不正確，請檢查 .env 的 ALPHA_VANTAGE_KEY。')
    }
    if (/per day|rate limit/i.test(message)) {
      await writeSafely(usageFile, `${JSON.stringify({ sent, blockedUntil: now() + DAY / 8 }, null, 1)}\n`)
      throw new ServiceError(429, '美股資料今天的查詢次數用完了，明天會恢復。')
    }
    throw new ServiceError(502, 'Alpha Vantage 沒有提供這項資料。')
  }

  return async function read(name: string, symbol: string): Promise<UsData> {
    const days = FUNCTIONS[name]
    if (days === undefined) throw new ServiceError(400, `不支援的資料種類：${name}`)
    if (!/^[A-Z][A-Z0-9.]{0,9}$/.test(symbol)) throw new ServiceError(400, `代號格式不正確：${symbol}`)
    const file = join(folder, name, `${symbol}_.json`)
    const saved = await readJson<CacheFile>(file)
    if (saved && now() - saved.checkedAt < days * DAY) return { data: saved.data }

    // 排隊查詢，同時打開幾個分頁也不會超過每秒的上限
    const task = queue.then(async (): Promise<UsData> => {
      const newer = await readJson<CacheFile>(file)
      if (newer && now() - newer.checkedAt < days * DAY) return { data: newer.data }
      const data = await query(name, symbol.replace('.', '-'))
      await mkdir(join(folder, name), { recursive: true })
      await writeSafely(file, toText({ checkedAt: now(), data }))
      return { data }
    })
    queue = task.catch(() => null)
    try {
      return await task
    } catch (error) {
      if (!saved) throw error
      return { data: saved.data, problem: error instanceof Error ? error.message : String(error) }
    }
  }
}
