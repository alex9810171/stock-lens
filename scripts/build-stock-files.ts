// 把 data 資料夾累積的資料轉成一檔股票一個檔，網站只需要載入正在看的那一檔。
// 產生的檔案放在 public/data/twse，不提交到 git。
import { mkdir, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { StockFile } from '../src/lib/stockFile.ts'
import { listPeriods, readTable, writeSafely, type Dataset } from './store.ts'

const DATASETS: Dataset[] = ['prices', 'valuations', 'revenue', 'eps']

export async function collectStocks(root: string): Promise<Map<string, StockFile>> {
  const stocks = new Map<string, StockFile>()
  for (const dataset of DATASETS) {
    for (const period of await listPeriods(root, dataset)) {
      const table = await readTable(root, dataset, period)
      for (const [code, ...cells] of table!.rows) {
        let stock = stocks.get(code)
        if (!stock) {
          stock = { prices: [], valuations: [], revenue: [], eps: [] }
          stocks.set(code, stock)
        }
        ;(stock[dataset] as unknown[]).push([period, ...cells])
      }
    }
  }
  return stocks
}

export async function buildStockFiles(root: string, output: string): Promise<number> {
  const stocks = await collectStocks(root)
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
  return stocks.size
}

export async function buildSiteData(): Promise<void> {
  const root = fileURLToPath(new URL('../data', import.meta.url))
  const output = fileURLToPath(new URL('../public/data/twse', import.meta.url))
  console.log(`已產生 ${await buildStockFiles(root, output)} 檔股票的資料`)
}

if (import.meta.main) await buildSiteData()
