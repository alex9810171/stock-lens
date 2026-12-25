// 從 FinMind 下載完整的歷史資料，存進 history 資料夾，一檔股票一個檔。
// FinMind 的條款不允許對外散布，所以這個資料夾只在本機使用，不提交到 git。
//
// 沒有指定股票時，從成交金額最大的開始，略過已經存好的。中斷後再執行一次就會接著下載。
// 指定股票時會重新下載，例如：npm run save-history 2330 0050
import { mkdir, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import {
  fetchInstitutional,
  fetchMonthlyRevenue,
  fetchPrices,
  fetchQuarterlyEps,
  fetchValuations,
  type RequestRows,
} from '../src/lib/finmind.ts'
import { toHistoryFile, type HistoryFile } from '../src/lib/historyFile.ts'
import type { StockFile } from '../src/lib/stockFile.ts'
import { collectStocks } from './build-stock-files.ts'
import { writeSafely } from './store.ts'

const START = '1990-01-01'
const MINUTE = 60_000

/** FinMind 沒有 token 時每小時最多 300 次，留一些給同時開著的網頁 */
export const PER_HOUR = 260
const SPACING = 1000

/**
 * 查詢失敗後，每次重試前要等幾分鐘。沒有列出的錯誤不重試。
 * 短時間內累積大量 4xx 會被封鎖 IP，所以額度用完時要等久一點，不能一直重試。
 */
function retryWaits(status: number | null): number[] {
  if (status === 402) return [20, 20, 20, 20]
  // IP 被封鎖，30 分鐘後自動解除
  if (status === 403) return [40, 40]
  // 斷線、逾時或伺服器錯誤。每週日 00:00 到 03:00 是 FinMind 的維護時間
  if (status === null || status >= 500) return [1, 5, 15, 30, 60, 60, 60]
  return []
}

interface Tools {
  fetch: (url: string) => Promise<Response>
  now: () => number
  sleep: (milliseconds: number) => Promise<unknown>
  log: (message: string) => void
}

/** 建立會控制速度的查詢方式：任何一小時內都不超過 PER_HOUR 次，失敗時等待後重試 */
export function createRequester({ fetch, now, sleep, log }: Tools): RequestRows {
  let sent: number[] = []

  async function waitForTurn() {
    const earliest = Math.max(
      (sent.at(-1) ?? -Infinity) + SPACING,
      (sent.at(-PER_HOUR) ?? -Infinity) + 60 * MINUTE,
    )
    const wait = earliest - now()
    if (wait > MINUTE) log(`這小時的查詢次數已用完，${Math.ceil(wait / MINUTE)} 分鐘後繼續`)
    if (wait > 0) await sleep(wait)
    sent = [...sent.slice(1 - PER_HOUR), now()]
  }

  return async (url) => {
    for (let attempt = 0; ; attempt += 1) {
      await waitForTurn()
      let status: number | null = null
      let reason: string
      try {
        const response = await fetch(url)
        status = response.status
        if (response.ok) {
          const { data } = (await response.json()) as { data?: unknown }
          if (Array.isArray(data)) return data
          throw new Error('回傳的資料格式不正確')
        }
        reason = `HTTP ${status}`
      } catch (error) {
        // 傳到一半中斷時狀態是 200，但內容不完整，和斷線一樣處理
        status = null
        reason = error instanceof Error ? error.message : String(error)
      }
      const wait = retryWaits(status)[attempt]
      if (wait === undefined) throw new Error(`FinMind 查詢失敗（${reason}）：${url}`)
      log(`FinMind 查詢失敗（${reason}），${wait} 分鐘後重試`)
      await sleep(wait * MINUTE)
    }
  }
}

/** ETF、特別股等商品沒有本益比、月營收和 EPS，不必浪費查詢次數 */
const hasFundamentals = ({ valuations, revenue, eps }: StockFile) =>
  valuations.length + revenue.length + eps.length > 0

/** 下載一檔股票的所有歷史資料。FinMind 沒有這檔股票的股價時是 null。 */
export async function downloadHistory(
  code: string,
  stock: StockFile,
  request: RequestRows,
): Promise<HistoryFile | null> {
  const prices = await fetchPrices(code, START, request)
  if (prices.length === 0) return null
  const complete = hasFundamentals(stock)
  return toHistoryFile({
    prices,
    institutional: await fetchInstitutional(code, START, request),
    valuations: complete ? await fetchValuations(code, START, request) : [],
    revenue: complete ? await fetchMonthlyRevenue(code, START, request) : [],
    eps: complete ? await fetchQuarterlyEps(code, START, request) : [],
  })
}

/** 最近一個交易日的成交金額，用來決定下載順序 */
function tradedValue({ prices }: StockFile): number {
  const latest = prices.at(-1)
  if (!latest) return 0
  const [, , , , close, volume] = latest
  return (close ?? 0) * volume
}

/** 決定要下載哪些股票 */
export function chooseCodes(
  stocks: Map<string, StockFile>,
  requested: string[],
  existing: Set<string>,
): string[] {
  const unknown = requested.filter((code) => !stocks.has(code))
  if (unknown.length > 0) throw new Error(`找不到上市股票：${unknown.join('、')}`)
  if (requested.length > 0) return requested
  return [...stocks]
    .filter(([code]) => !existing.has(code))
    .sort(([, a], [, b]) => tradedValue(b) - tradedValue(a))
    .map(([code]) => code)
}

async function main() {
  const data = fileURLToPath(new URL('../data', import.meta.url))
  const output = fileURLToPath(new URL('../history', import.meta.url))
  const log = (message: string) =>
    console.log(`${new Date().toLocaleTimeString('sv-SE', { timeZone: 'Asia/Taipei' })} ${message}`)

  const stocks = await collectStocks(data)
  if (stocks.size === 0) throw new Error('data 資料夾沒有資料，請先執行 npm run sync-data')
  await mkdir(output, { recursive: true })
  const existing = new Set((await readdir(output)).map((name) => name.replace(/\.json$/, '')))
  const codes = chooseCodes(stocks, process.argv.slice(2), existing)

  const queries = codes.reduce((sum, code) => sum + (hasFundamentals(stocks.get(code)!) ? 5 : 2), 0)
  const hours = Math.ceil(queries / PER_HOUR)
  log(`要下載 ${codes.length} 檔，共查詢 ${queries} 次，大約 ${hours} 小時。可以隨時中斷，之後再接著下載`)

  const request = createRequester({
    fetch: (url) => fetch(url, { signal: AbortSignal.timeout(MINUTE) }),
    now: Date.now,
    sleep,
    log,
  })
  for (const [index, code] of codes.entries()) {
    const history = await downloadHistory(code, stocks.get(code)!, request)
    if (history) await writeSafely(join(output, `${code}.json`), JSON.stringify(history))
    const result = history
      ? `已存檔，${history.prices[0]![0]} 起共 ${history.prices.length} 個交易日`
      : 'FinMind 沒有股價資料，略過'
    log(`[${index + 1}/${codes.length}] ${code} ${result}`)
  }
}

if (import.meta.main) await main()
