// 更新搜尋用的上市、上櫃證券清單和產業。這些來源沒有 CORS，瀏覽器不能直接呼叫，所以先存成靜態檔。
import { mkdir, writeFile } from 'node:fs/promises'
import type { StockCells, StockListFile } from '../src/lib/siteFiles.ts'
import { isListed } from './parse-tpex.ts'
import { parseIndustries, parseStockList, type SourceRow } from './parse-twse.ts'
import { toText } from './store.ts'

const TWSE = 'https://openapi.twse.com.tw/v1'
const TPEX = 'https://www.tpex.org.tw/openapi/v1'
const OUTPUT = new URL('../public/data/stocks.json', import.meta.url)

async function download(url: string, minimum: number): Promise<SourceRow[]> {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error(`${url} 回應 HTTP ${response.status}`)
  const rows = (await response.json()) as SourceRow[]
  if (!Array.isArray(rows) || rows.length < minimum) {
    throw new Error(`${url} 只收到 ${rows.length} 筆，資料可能不完整，保留原本的清單`)
  }
  return rows
}

const [twsePrices, tpexPrices, twseCompanies, tpexCompanies] = await Promise.all([
  download(`${TWSE}/exchangeReport/STOCK_DAY_ALL`, 1000),
  download(`${TPEX}/tpex_mainboard_daily_close_quotes`, 800),
  download(`${TWSE}/opendata/t187ap03_L`, 900),
  download(`${TPEX}/mopsfin_t187ap03_O`, 700),
])

const industries = parseIndustries([...twseCompanies, ...tpexCompanies])
const withIndustry = ([code, name]: [string, string]): StockCells => {
  const industry = industries.get(code)
  return industry ? [code, name, industry] : [code, name]
}

const twse = parseStockList(twsePrices)
const tpex = parseStockList(tpexPrices.filter(isListed))
const list: StockListFile = {
  date: twse.date,
  twse: twse.stocks.map(withIndustry),
  tpex: tpex.stocks.map(withIndustry),
}

await mkdir(new URL('.', OUTPUT), { recursive: true })
await writeFile(OUTPUT, toText(list))
console.log(`已更新上市 ${list.twse.length} 檔、上櫃 ${list.tpex.length} 檔，資料日期 ${list.date}`)
