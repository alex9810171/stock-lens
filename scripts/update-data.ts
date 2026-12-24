// 下載證交所開放資料的最新一期，累積到 data 資料夾。可以重複執行，同一天的資料不會重複。
import { fileURLToPath } from 'node:url'
import { todayInTaipei } from '../src/lib/dates.ts'
import { parseCsv } from './csv.ts'
import {
  parseEps,
  parsePrices,
  parseRevenue,
  parseValuations,
  type SourceRow,
} from './parse-twse.ts'
import { mergePeriod, saveDaily, type SaveResult } from './store.ts'

const DATA = fileURLToPath(new URL('../data', import.meta.url))
const today = todayInTaipei()

interface Job {
  name: string
  /** 政府資料開放平臺登記的下載網址 */
  csv: string
  /** 證交所 OpenAPI 的同一份資料，通常晚一天更新，剛好能補上前一天漏掉的資料 */
  api: string
  save: (rows: SourceRow[], isMain: boolean) => Promise<[period: string, SaveResult][]>
}

const API = 'https://openapi.twse.com.tw/v1'

const JOBS: Job[] = [
  {
    name: '每日股價',
    csv: 'https://www.twse.com.tw/exchangeReport/STOCK_DAY_ALL?response=open_data',
    api: `${API}/exchangeReport/STOCK_DAY_ALL`,
    async save(rows, overwrite) {
      const table = parsePrices(rows)
      const isFilled = (row: (typeof table.rows)[number]) => row[4] !== null
      const rule = { today, minimum: 1000, isFilled, overwrite }
      return [[table.period, await saveDaily(DATA, 'prices', table, rule)]]
    },
  },
  {
    name: '本益比',
    csv: 'https://www.twse.com.tw/rwd/zh/afterTrading/BWIBBU_d?response=open_data',
    api: `${API}/exchangeReport/BWIBBU_ALL`,
    async save(rows, overwrite) {
      const table = parseValuations(rows)
      const isFilled = (row: (typeof table.rows)[number]) => row[2] !== null
      const rule = { today, minimum: 800, isFilled, overwrite }
      return [[table.period, await saveDaily(DATA, 'valuations', table, rule)]]
    },
  },
  {
    name: '月營收',
    csv: 'https://mopsfin.twse.com.tw/opendata/t187ap05_L.csv',
    api: `${API}/opendata/t187ap05_L`,
    async save(rows, overwrite) {
      const { current, previous } = parseRevenue(rows)
      const results: [string, SaveResult][] = []
      for (const table of current) {
        results.push([table.period, await mergePeriod(DATA, 'revenue', table, overwrite)])
      }
      for (const table of previous) {
        results.push([table.period, await mergePeriod(DATA, 'revenue', table, false)])
      }
      return results
    },
  },
  {
    name: 'EPS',
    csv: 'https://mopsfin.twse.com.tw/opendata/t187ap14_L.csv',
    api: `${API}/opendata/t187ap14_L`,
    async save(rows, overwrite) {
      const results: [string, SaveResult][] = []
      for (const table of parseEps(rows)) {
        results.push([table.period, await mergePeriod(DATA, 'eps', table, overwrite)])
      }
      return results
    },
  },
]

async function download(url: string): Promise<SourceRow[]> {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const text = await response.text()
  const rows: unknown = url.startsWith(API) ? JSON.parse(text) : parseCsv(text)
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('沒有收到資料')
  return rows
}

const RESULT_TEXT: Record<SaveResult, string> = {
  added: '新增',
  updated: '更新',
  unchanged: '沒有變動',
}

let failed = false
for (const job of JOBS) {
  let succeeded = false
  for (const [label, url] of [['CSV', job.csv], ['OpenAPI', job.api]] as const) {
    try {
      const results = await job.save(await download(url), label === 'CSV')
      const summary = results.map(([period, result]) => `${period} ${RESULT_TEXT[result]}`)
      console.log(`${job.name}（${label}）：${summary.join('、')}`)
      succeeded = true
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      console.warn(`${job.name}（${label}）失敗，保留原本的資料：${reason}`)
    }
  }
  if (!succeeded) failed = true
}

// 兩個來源都失敗時回報錯誤，GitHub Actions 才會通知
if (failed) process.exitCode = 1
