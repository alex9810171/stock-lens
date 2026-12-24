// 更新搜尋用的上市證券清單。證交所 OpenAPI 沒有 CORS，瀏覽器不能直接呼叫，所以先存成靜態檔。
import { mkdir, writeFile } from 'node:fs/promises'
import { parseStockList, type SourceRow } from './parse-twse.ts'

const SOURCE = 'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL'
const OUTPUT = new URL('../public/data/stocks.json', import.meta.url)
const MINIMUM_COUNT = 1000

const response = await fetch(SOURCE, { signal: AbortSignal.timeout(30_000) })
if (!response.ok) throw new Error(`證交所回應 HTTP ${response.status}`)

const list = parseStockList((await response.json()) as SourceRow[])
if (list.stocks.length < MINIMUM_COUNT) {
  throw new Error(`只收到 ${list.stocks.length} 檔，資料可能不完整，保留原本的清單`)
}

await mkdir(new URL('.', OUTPUT), { recursive: true })
await writeFile(OUTPUT, `${JSON.stringify(list)}\n`)
console.log(`已更新 ${list.stocks.length} 檔，資料日期 ${list.date}`)
