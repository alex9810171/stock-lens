// 從 FinMind 下載完整的歷史資料，存進 history 資料夾，一檔股票一個檔。
// FinMind 的條款不允許對外散布，所以這個資料夾只在本機使用，不提交到 git。
//
// 沒有指定股票時，先下載成交金額較大的上市 ETF，再從成交金額最大的上市股票開始，最後是上櫃，略過已經存好的。
// 中斷後再執行一次就會接著下載。舊檔案缺少後來新增的項目時，只補缺少的部分。
// 指定股票時會重新下載，例如：npm run save-history 2330 0050
import { mkdir, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import {
  fetchDividends,
  fetchEarnings,
  fetchInstitutional,
  fetchMonthlyRevenue,
  fetchPrices,
  fetchReductions,
  fetchSplits,
  fetchValuations,
  type RequestRows,
} from '../src/lib/finmind.ts'
import { unexplainedHalts, type DividendRecord } from '../src/lib/dividends.ts'
import {
  savedDividends,
  savedPrices,
  toDividendCells,
  toEpsCells,
  toHistoryFile,
  toReductionCells,
  toStatementCells,
  type HistoryFile,
} from '../src/lib/historyFile.ts'
import { toDailyPrices, type PriceRecord } from '../src/lib/prices.ts'
import type { StockFile } from '../src/lib/stockFile.ts'
import { collectStocks, DATA_FOLDERS, tpexFolder } from './build-stock-files.ts'
import { createUsage, USAGE_FOLDER, type Usage } from './finmind-usage.ts'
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
  if (status === 402) return [30, 30, 30, 30]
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
  /** 和本機網站共用的額度。省略時只計算自己的查詢 */
  usage?: Pick<Usage, 'waitTime' | 'record' | 'block'>
}

/** 建立會控制速度的查詢方式：任何一小時內都不超過 PER_HOUR 次，失敗時等待後重試 */
export function createRequester({ fetch, now, sleep, log, usage }: Tools): RequestRows {
  let sent: number[] = []

  async function waitForTurn() {
    const earliest = Math.max(
      (sent.at(-1) ?? -Infinity) + SPACING,
      (sent.at(-PER_HOUR) ?? -Infinity) + 60 * MINUTE,
    )
    const wait = earliest - now()
    if (wait > MINUTE) log(`這小時的查詢次數已用完，${Math.ceil(wait / MINUTE)} 分鐘後繼續`)
    if (wait > 0) await sleep(wait)
    // 網站也用了一部分額度，或剛被限制時，要再多等一下
    for (let shared = usage?.waitTime() ?? 0; shared > 0; shared = usage!.waitTime()) {
      log(`額度和網站共用，${Math.ceil(shared / MINUTE)} 分鐘後繼續`)
      await sleep(shared)
    }
    sent = [...sent.slice(1 - PER_HOUR), now()]
    usage?.record()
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
      if (status === 402 || status === 403) usage?.block()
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

/** 股價有無法解釋的停牌跳動時才查詢減資。分割紀錄全市場只查 1 次，之後共用 */
async function findReductions(
  code: string,
  prices: PriceRecord[],
  dividends: DividendRecord[],
  request: RequestRows,
) {
  const splits = await fetchSplits(code, request)
  return unexplainedHalts(toDailyPrices(prices), dividends, splits).length > 0
    ? fetchReductions(code, START, request)
    : []
}

/** 相同的查詢只送出一次，用在全市場共用的分割紀錄 */
export function rememberSplits(request: RequestRows): RequestRows {
  let splits: Promise<unknown[]> | undefined
  return (url) => (url.includes('TaiwanStockSplitPrice') ? (splits ??= request(url)) : request(url))
}

/** 下載一檔股票的所有歷史資料。FinMind 沒有這檔股票的股價時是 null。 */
export async function downloadHistory(
  code: string,
  stock: StockFile,
  request: RequestRows,
): Promise<HistoryFile | null> {
  const prices = await fetchPrices(code, START, request)
  if (prices.length === 0) return null
  const complete = hasFundamentals(stock)
  const dividends = await fetchDividends(code, START, request)
  return toHistoryFile({
    prices,
    dividends,
    reductions: await findReductions(code, prices, dividends, request),
    institutional: await fetchInstitutional(code, START, request),
    valuations: complete ? await fetchValuations(code, START, request) : [],
    revenue: complete ? await fetchMonthlyRevenue(code, START, request) : [],
    ...(complete ? await fetchEarnings(code, START, request) : { eps: [], statements: [] }),
  })
}

/** 舊檔案缺少後來新增的項目 */
export const isIncomplete = ({ dividends, statements, reductions }: HistoryFile) =>
  dividends === undefined || statements === undefined || reductions === undefined

/** 只補上舊檔案缺少的項目，其他資料不重新下載 */
export async function fillHistory(
  code: string,
  stock: StockFile,
  file: HistoryFile,
  request: RequestRows,
): Promise<HistoryFile> {
  const filled = { ...file }
  if (filled.dividends === undefined) {
    filled.dividends = toDividendCells(await fetchDividends(code, START, request))
  }
  if (filled.statements === undefined) {
    const { eps, statements } = hasFundamentals(stock)
      ? await fetchEarnings(code, START, request)
      : { eps: [], statements: [] }
    filled.eps = toEpsCells(eps)
    filled.statements = toStatementCells(statements)
  }
  if (filled.reductions === undefined) {
    filled.reductions = toReductionCells(
      await findReductions(code, savedPrices(file), savedDividends(filled), request),
    )
  }
  return filled
}

/** 完整下載一檔要查詢幾次 */
const queriesFor = (stock: StockFile) => (hasFundamentals(stock) ? 6 : 3)

/** 最近一個交易日的成交金額，用來決定下載順序 */
function tradedValue({ prices }: StockFile): number {
  const latest = prices.at(-1)
  if (!latest) return 0
  const [, , , , close, volume] = latest
  return (close ?? 0) * volume
}

/** 比較表現用得到的台股 ETF，先下載成交金額較大的幾檔 */
const FIRST_ETFS = 30
const isEtf = (code: string) => code.startsWith('00')

/** 決定要下載哪些股票，complete 是已經存好、不缺項目的代號 */
export function chooseCodes(
  stocks: Map<string, StockFile>,
  requested: string[],
  complete: Set<string>,
  tpex: Set<string> = new Set(),
): string[] {
  const unknown = requested.filter((code) => !stocks.has(code))
  if (unknown.length > 0) throw new Error(`找不到上市或上櫃股票：${unknown.join('、')}`)
  if (requested.length > 0) return requested
  const byValue = [...stocks]
    .sort(([, a], [, b]) => tradedValue(b) - tradedValue(a))
    .map(([code]) => code)
  const twse = byValue.filter((code) => !tpex.has(code))
  const first = twse.filter(isEtf).slice(0, FIRST_ETFS)
  return [...new Set([...first, ...twse, ...byValue])].filter((code) => !complete.has(code))
}

/** 讀取已經存好的檔案。沒有存過，或內容損毀時是 null */
async function readHistory(file: string): Promise<HistoryFile | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as HistoryFile
  } catch {
    return null
  }
}

async function main() {
  const output = fileURLToPath(new URL('../history', import.meta.url))
  const log = (message: string) =>
    console.log(`${new Date().toLocaleTimeString('sv-SE', { timeZone: 'Asia/Taipei' })} ${message}`)

  const stocks = await collectStocks(...DATA_FOLDERS)
  const tpex = await collectStocks(...DATA_FOLDERS.map(tpexFolder))
  if (stocks.size === 0) throw new Error('data 資料夾沒有資料，請先執行 npm run sync-data')
  await mkdir(output, { recursive: true })

  const requested = process.argv.slice(2)
  const complete = new Set<string>()
  // 指定股票時重新下載整檔，所以不讀舊檔案
  const incomplete = new Set<string>()
  if (requested.length === 0) {
    for (const name of await readdir(output)) {
      if (!name.endsWith('.json')) continue
      const code = name.replace(/\.json$/, '')
      const file = await readHistory(join(output, name))
      if (file) (isIncomplete(file) ? incomplete : complete).add(code)
    }
  }
  const codes = chooseCodes(stocks, requested, complete, new Set(tpex.keys()))

  const queries = codes.reduce((sum, code) => {
    const all = queriesFor(stocks.get(code)!)
    return sum + (incomplete.has(code) ? (all === 6 ? 2 : 1) : all)
  }, 0)
  const hours = Math.ceil(queries / PER_HOUR)
  log(`要下載 ${codes.length} 檔，共查詢 ${queries} 次，大約 ${hours} 小時。可以隨時中斷，之後再接著下載`)

  const request = rememberSplits(
    createRequester({
      fetch: (url) => fetch(url, { signal: AbortSignal.timeout(MINUTE) }),
      now: Date.now,
      sleep,
      log,
      usage: createUsage(USAGE_FOLDER, 'save-history'),
    }),
  )
  for (const [index, code] of codes.entries()) {
    const file = join(output, `${code}.json`)
    const stock = stocks.get(code)!
    const old = incomplete.has(code) ? await readHistory(file) : null
    const history = old
      ? await fillHistory(code, stock, old, request)
      : await downloadHistory(code, stock, request)
    if (history) await writeSafely(file, JSON.stringify(history))
    const result = !history
      ? 'FinMind 沒有股價資料，略過'
      : old
        ? '已補上除權息和損益表'
        : `已存檔，${history.prices[0]![0]} 起共 ${history.prices.length} 個交易日`
    log(`[${index + 1}/${codes.length}] ${code} ${result}`)
  }
}

if (import.meta.main) await main()
