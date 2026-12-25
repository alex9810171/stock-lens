// 把 data 資料夾累積的資料轉成一檔股票一個檔，網站只需要載入正在看的那一檔。
// 另外產生一個全市場的最新報價，給清單使用。產生的檔案都不提交到 git。
import { mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { toDailyPrices } from '../src/lib/prices.ts'
import { growthRate } from '../src/lib/fundamentals.ts'
import type { QuotesFile, ScreenerFile, UpcomingDividend } from '../src/lib/siteFiles.ts'
import { storedPrices, type StockFile } from '../src/lib/stockFile.ts'
import { buildMarketFile, readSnapshot } from './market-file.ts'
import { listPeriods, readTable, writeSafely } from './store.ts'

const DATASETS = ['prices', 'valuations', 'revenue', 'eps', 'institutional'] as const

/** 櫃買中心的資料放在同一個資料夾底下的 tpex，兩個市場的日期和筆數才能分開檢查 */
export const tpexFolder = (root: string) => join(root, 'tpex')

/**
 * 合併幾個資料夾的累積資料。同一檔股票同一天出現兩次時，採用前面的資料夾。
 * 兩個市場的代號不會重複，所以放在一起。
 */
export async function collectStocks(...roots: string[]): Promise<Map<string, StockFile>> {
  const stocks = new Map<string, StockFile>()
  for (const dataset of DATASETS) {
    const rows = new Map<string, Map<string, unknown[]>>()
    for (const root of roots.flatMap((folder) => [folder, tpexFolder(folder)])) {
      for (const period of await listPeriods(root, dataset)) {
        const table = await readTable(root, dataset, period)
        for (const [code, ...cells] of table!.rows) {
          let periods = rows.get(code)
          if (!periods) rows.set(code, (periods = new Map()))
          // 欄位比較多的那一份優先，因為 data 分支的舊資料還沒有成交金額
          const known = periods.get(period)
          if (!known || known.length < cells.length + 1) periods.set(period, [period, ...cells])
        }
      }
    }
    for (const [code, periods] of rows) {
      let stock = stocks.get(code)
      if (!stock) {
        stock = { prices: [], valuations: [], revenue: [], eps: [] }
        stocks.set(code, stock)
      }
      const sorted = [...periods.keys()].sort().map((period) => periods.get(period)!)
      ;(stock as unknown as Record<string, unknown[]>)[dataset] = sorted
    }
  }
  return stocks
}

export async function buildStockFiles(
  stocks: Map<string, StockFile>,
  output: string,
): Promise<void> {
  if (stocks.size === 0) {
    throw new Error('data 資料夾沒有累積的資料，請先執行 npm run sync-data')
  }
  await mkdir(output, { recursive: true })
  await Promise.all(
    [...stocks].map(([code, stock]) =>
      writeSafely(join(output, `${code}.json`), JSON.stringify(stock)),
    ),
  )
  for (const name of await readdir(output)) {
    if (!stocks.has(name.replace(/\.json$/, ''))) await rm(join(output, name))
  }
}

/**
 * 每檔股票最新一天有成交的報價。
 * 來源的漲跌 0 可能是平盤，也可能是除權息日沒有參考價，平常用前一天的收盤價分辨。
 * flat 是另外確認過的平盤，見 findFirstDayFlat。
 */
export function buildQuotes(stocks: Map<string, StockFile>, flat = new Set<string>()): QuotesFile {
  const quotes: QuotesFile = {}
  for (const [code, stock] of stocks) {
    const latest = toDailyPrices(storedPrices(stock)).at(-1)
    if (!latest) continue
    const { date, close, volume } = latest
    const change = latest.change ?? (flat.has(code) ? 0 : null)
    // 舊資料沒有成交金額，用收盤價估算
    const amount = stock.prices.findLast(([day]) => day === date)?.[7]
    quotes[code] = [date, close, change, volume, amount ?? Math.round(close * volume)]
  }
  return quotes
}

/**
 * 市場剛開始累積、只有一天資料時，沒有前一天可以比較。
 * 這時不在官方除權息名單上，漲跌又是 0 的就是平盤。folders 是同一個市場的資料夾。
 */
export async function findFirstDayFlat(
  folders: string[],
  upcoming: Pick<UpcomingDividend, 'code' | 'date'>[],
): Promise<string[]> {
  const periods = await Promise.all(folders.map((root) => listPeriods(root, 'prices')))
  const [day, ...others] = new Set(periods.flat())
  if (!day || others.length > 0) return []
  const root = folders[periods.findIndex((days) => days.includes(day))]!
  const table = await readTable<(number | null)[]>(root, 'prices', day)
  const excluded = new Set(upcoming.filter(({ date }) => date === day).map(({ code }) => code))
  return table!.rows.flatMap(([code, ...cells]) => (cells[5] === 0 && !excluded.has(code) ? code : []))
}

/** 選股用的數字。各公司公布時間不同，只採用同一天、同一個月和同一季的資料，才能互相比較 */
export function buildScreener(stocks: Map<string, StockFile>): ScreenerFile {
  const files = [...stocks.values()]
  const newest = (periodsOf: (file: StockFile) => [string, ...unknown[]][]) =>
    files.reduce((latest, file) => {
      const period = periodsOf(file).at(-1)?.[0] ?? ''
      return period > latest ? period : latest
    }, '')
  const date = newest((file) => file.valuations)
  const quarter = newest((file) => file.eps)
  // 新的月份剛開始公布時只有幾家，等半數以上的公司都有了才改用
  const months = Map.groupBy(
    files.flatMap(({ revenue }) => revenue.map(([month]) => month)),
    (month) => month,
  )
  const companies = files.filter(({ revenue }) => revenue.length > 0).length
  const month =
    [...months]
      .filter(([, list]) => list.length * 2 >= companies)
      .map(([period]) => period)
      .sort()
      .at(-1) ?? ''

  const rows: ScreenerFile['rows'] = {}
  for (const [code, { valuations, revenue, eps }] of stocks) {
    const valuation = valuations.find(([day]) => day === date)
    const sales = revenue.find(([period]) => period === month)
    const earned = eps.find(([period]) => period === quarter)
    if (!valuation && !sales && !earned) continue
    const growth = sales ? growthRate(sales[1], sales[2]) : null
    rows[code] = [
      valuation?.[1] ?? null,
      valuation?.[2] ?? null,
      valuation?.[3] ?? null,
      growth === null ? null : Math.round(growth * 100) / 100,
      earned?.[1] ?? null,
    ]
  }
  return { date, month, quarter, rows }
}

const folder = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url))

/** 累積資料的來源：data 分支優先，本機自己下載的開放資料補上還沒有的部分 */
export const DATA_FOLDERS = [folder('data'), folder('local/data')]

export async function buildSiteData(): Promise<void> {
  const output = folder('public/data')
  const stocks = await collectStocks(...DATA_FOLDERS)
  await buildStockFiles(stocks, join(output, 'twse'))
  const market = await buildMarketFile(await readSnapshot(DATA_FOLDERS), DATA_FOLDERS)
  const flat = await Promise.all(
    [DATA_FOLDERS, DATA_FOLDERS.map(tpexFolder)].map((roots) => findFirstDayFlat(roots, market.upcoming)),
  )
  const quotes = buildQuotes(stocks, new Set(flat.flat()))
  await writeSafely(join(output, 'quotes.json'), JSON.stringify(quotes))
  await writeSafely(join(output, 'screener.json'), JSON.stringify(buildScreener(stocks)))
  await writeSafely(join(output, 'market.json'), JSON.stringify(market))
  console.log(`已產生 ${stocks.size} 檔股票的資料`)
}

if (import.meta.main) await buildSiteData()
