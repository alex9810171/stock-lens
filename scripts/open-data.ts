// 證交所和櫃買中心的開放資料：下載最新一期，累積到指定的資料夾。
// 可以重複執行，同一天的資料不會重複。其中一項失敗時，其他項目仍然會存檔。
import { todayInTaipei } from '../src/lib/dates.ts'
import { tpexFolder } from './build-stock-files.ts'
import { parseCsv } from './csv.ts'
import { saveSnapshot } from './market-file.ts'
import { parseIndex, parseSectors, parseUpcoming } from './parse-market.ts'
import { isListed } from './parse-tpex.ts'
import {
  parseEps,
  parseInstitutional,
  parsePrices,
  parseRevenue,
  parseValuations,
  type SourceRow,
} from './parse-twse.ts'
import { mergePeriod, saveDaily, type SaveResult } from './store.ts'

type Results = [period: string, SaveResult][]

interface Job {
  name: string
  /** 政府資料開放平臺登記的下載網址 */
  csv: string
  /** 機構自己的 OpenAPI，內容相同，用來補主要來源漏掉的資料。沒有的項目省略 */
  api?: string
  /** 兩個來源的內容不完全相同時，改以 OpenAPI 為主 */
  prefersApi?: boolean
  /** isMain 為 false 時只補還沒有的資料，不改寫已經存好的 */
  save: (rows: SourceRow[], isMain: boolean) => Promise<Results>
}

const TWSE = 'https://openapi.twse.com.tw/v1'
const TPEX = 'https://www.tpex.org.tw/openapi/v1'
const TPEX_CSV = 'https://www.tpex.org.tw/web/stock'
const MOPS = 'https://mopsfin.twse.com.tw/opendata'

/** 每檔至少要有幾檔有數值，少於這個數字代表資料不完整 */
interface Minimum {
  prices: number
  valuations: number
}

/** 兩個市場都有的四種個股資料，欄位不同但存法相同 */
function stockJobs(root: string, today: string, minimum: Minimum) {
  return {
    async prices(rows: SourceRow[], overwrite: boolean): Promise<Results> {
      const table = parsePrices(rows)
      const isFilled = (row: (typeof table.rows)[number]) => row[4] !== null
      const rule = { today, minimum: minimum.prices, isFilled, overwrite }
      return [[table.period, await saveDaily(root, 'prices', table, rule)]]
    },
    async valuations(rows: SourceRow[], overwrite: boolean): Promise<Results> {
      const table = parseValuations(rows)
      const isFilled = (row: (typeof table.rows)[number]) => row[2] !== null
      const rule = { today, minimum: minimum.valuations, isFilled, overwrite }
      return [[table.period, await saveDaily(root, 'valuations', table, rule)]]
    },
    async revenue(rows: SourceRow[], overwrite: boolean): Promise<Results> {
      const { current, previous } = parseRevenue(rows)
      const results: Results = []
      for (const table of current) {
        results.push([table.period, await mergePeriod(root, 'revenue', table, overwrite)])
      }
      for (const table of previous) {
        results.push([table.period, await mergePeriod(root, 'revenue', table, false)])
      }
      return results
    },
    async eps(rows: SourceRow[], overwrite: boolean): Promise<Results> {
      const results: Results = []
      for (const table of parseEps(rows)) {
        results.push([table.period, await mergePeriod(root, 'eps', table, overwrite)])
      }
      return results
    },
  }
}

function createJobs(root: string, today: string): Job[] {
  const twse = stockJobs(root, today, { prices: 1000, valuations: 800 })
  const tpexRoot = tpexFolder(root)
  const tpex = stockJobs(tpexRoot, today, { prices: 700, valuations: 600 })

  const saveIndex =
    (dataset: 'index-twse' | 'index-tpex'): Job['save'] =>
    async (rows, overwrite) => {
      const results: Results = []
      for (const table of parseIndex(rows)) {
        results.push([table.period, await mergePeriod(root, dataset, table, overwrite)])
      }
      return results
    }
  const saveUpcoming =
    (key: 'upcomingTwse' | 'upcomingTpex'): Job['save'] =>
    async (rows, isMain) => {
      if (!isMain) return []
      await saveSnapshot(root, { [key]: { updated: today, rows: parseUpcoming(rows) } })
      return [[today, 'updated']]
    }

  return [
    {
      name: '上市每日股價',
      csv: 'https://www.twse.com.tw/exchangeReport/STOCK_DAY_ALL?response=open_data',
      api: `${TWSE}/exchangeReport/STOCK_DAY_ALL`,
      save: twse.prices,
    },
    {
      name: '上市本益比',
      csv: 'https://www.twse.com.tw/rwd/zh/afterTrading/BWIBBU_d?response=open_data',
      api: `${TWSE}/exchangeReport/BWIBBU_ALL`,
      save: twse.valuations,
    },
    {
      name: '上市月營收',
      csv: `${MOPS}/t187ap05_L.csv`,
      api: `${TWSE}/opendata/t187ap05_L`,
      save: twse.revenue,
    },
    {
      name: '上市 EPS',
      csv: `${MOPS}/t187ap14_L.csv`,
      api: `${TWSE}/opendata/t187ap14_L`,
      save: twse.eps,
    },
    {
      name: '上櫃每日股價',
      csv: `${TPEX_CSV}/aftertrading/otc_quotes_no1430/stk_wn1430_result.php?l=zh-tw&se=EW&o=data`,
      api: `${TPEX}/tpex_mainboard_daily_close_quotes`,
      // CSV 的成交量不含零股和盤後交易，OpenAPI 才和證交所的口徑相同
      prefersApi: true,
      save: (rows, isMain) => tpex.prices(rows.filter(isListed), isMain),
    },
    {
      name: '上櫃本益比',
      csv: `${TPEX_CSV}/aftertrading/peratio_analysis/pera_result.php?l=zh-tw&o=data`,
      api: `${TPEX}/tpex_mainboard_peratio_analysis`,
      save: tpex.valuations,
    },
    {
      name: '上櫃月營收',
      csv: `${MOPS}/t187ap05_O.csv`,
      api: `${TPEX}/mopsfin_t187ap05_O`,
      save: tpex.revenue,
    },
    {
      name: '上櫃 EPS',
      csv: `${MOPS}/t187ap14_O.csv`,
      api: `${TPEX}/mopsfin_t187ap14_O`,
      save: tpex.eps,
    },
    {
      name: '上櫃三大法人',
      csv: `${TPEX_CSV}/3insti/DAILY_TradE/3itrade_hedge_result.php?l=zh-tw&se=EW&t=D&o=data`,
      api: `${TPEX}/tpex_3insti_daily_trading`,
      async save(rows, overwrite) {
        const table = parseInstitutional(rows.filter(isListed))
        const rule = { today, minimum: 400, isFilled: () => true, overwrite }
        return [[table.period, await saveDaily(tpexRoot, 'institutional', table, rule)]]
      },
    },
    {
      name: '加權指數',
      csv: 'https://www.twse.com.tw/indicesReport/MI_5MINS_HIST?response=open_data',
      api: `${TWSE}/indicesReport/MI_5MINS_HIST`,
      save: saveIndex('index-twse'),
    },
    {
      name: '櫃買指數',
      csv: 'https://www.tpex.org.tw/www/zh-tw/indexInfo/inx?response=data',
      api: `${TPEX}/tpex_index`,
      save: saveIndex('index-tpex'),
    },
    {
      name: '類股指數',
      csv: 'https://www.twse.com.tw/exchangeReport/MI_INDEX?response=open_data',
      async save(rows) {
        const sectors = parseSectors(rows)
        await saveSnapshot(root, { sectors })
        return [[sectors.date, 'updated']]
      },
    },
    {
      name: '上市除權息預告',
      csv: 'https://www.twse.com.tw/exchangeReport/TWT48U_ALL?response=open_data',
      save: saveUpcoming('upcomingTwse'),
    },
    {
      name: '上櫃除權息預告',
      csv: `${TPEX_CSV}/exright/preAnnounce/prepost_result.php?l=zh-tw&o=data`,
      save: saveUpcoming('upcomingTpex'),
    },
  ]
}

async function download(url: string): Promise<SourceRow[]> {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const text = await response.text()
  const isJson = url.startsWith(TWSE) || url.startsWith(TPEX)
  const rows: unknown = isJson ? JSON.parse(text) : parseCsv(text)
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('沒有收到資料')
  return rows
}

const RESULT_TEXT: Record<SaveResult, string> = {
  added: '新增',
  updated: '更新',
  unchanged: '沒有變動',
}

/** 回傳兩個來源都失敗的項目名稱，全部成功時是空的 */
export async function updateOpenData(
  root: string,
  log: Pick<Console, 'log' | 'warn'> = console,
): Promise<string[]> {
  const failed: string[] = []
  for (const job of createJobs(root, todayInTaipei())) {
    let succeeded = false
    const sources = [['CSV', job.csv], ...(job.api ? [['OpenAPI', job.api]] : [])] as const
    for (const [label, url] of sources) {
      try {
        const isMain = label === (job.prefersApi ? 'OpenAPI' : 'CSV')
        const results = await job.save(await download(url!), isMain)
        const summary = results.map(([period, result]) => `${period} ${RESULT_TEXT[result]}`)
        if (summary.length > 0) log.log(`${job.name}（${label}）：${summary.join('、')}`)
        succeeded = true
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error)
        log.warn(`${job.name}（${label}）失敗，保留原本的資料：${reason}`)
      }
    }
    if (!succeeded) failed.push(job.name)
  }
  return failed
}
