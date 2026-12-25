import { createCache } from './cache.ts'
import type { IndexCells, MarketFile, QuotesFile, ScreenerFile } from './siteFiles.ts'
import type { Stock } from './stocks.ts'

const cached = createCache<unknown>()

/** 每天產生的全市場檔案。沒有檔案時丟出錯誤 */
const loadSiteFile = <T>(name: string, missing: string) =>
  cached(name, async () => {
    const response = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`)
    if (!response.ok || !response.headers.get('Content-Type')?.includes('json')) throw new Error(missing)
    return response.json()
  }) as Promise<T>

/** 大盤、類股和除權息預告 */
export const loadMarketFile = () =>
  loadSiteFile<MarketFile>('market', '還沒有大盤資料，請稍後再試。')

/** 本益比、營收年增率等選股用的數字 */
export const loadScreenerFile = () =>
  loadSiteFile<ScreenerFile>('screener', '還沒有選股用的資料，請稍後再試。')

export interface IndexSummary {
  date: string
  close: number
  change: number | null
  percent: number | null
  /** 走勢縮圖用的收盤價 */
  closes: number[]
}

/** 由每日收盤算出最新的漲跌 */
export function summarizeIndex(rows: { date: string; close: number }[]): IndexSummary | null {
  const latest = rows.at(-1)
  if (!latest) return null
  const before = rows.at(-2)?.close
  return {
    date: latest.date,
    close: latest.close,
    change: before === undefined ? null : latest.close - before,
    percent: before === undefined ? null : (latest.close / before - 1) * 100,
    closes: rows.map(({ close }) => close),
  }
}

export const toCloses = (rows: IndexCells[]) => rows.map(([date, , , , close]) => ({ date, close }))

export type RankingId = 'up' | 'down' | 'amount' | 'volume'

export const RANKINGS: { id: RankingId; label: string }[] = [
  { id: 'up', label: '漲幅' },
  { id: 'down', label: '跌幅' },
  { id: 'amount', label: '成交金額' },
  { id: 'volume', label: '成交量' },
]

export interface RankedStock {
  stock: Stock
  close: number
  percent: number | null
  volume: number
  amount: number
}

export interface MarketDay {
  date: string
  rows: RankedStock[]
}

/**
 * 最新交易日有成交的股票。那天沒有成交的不列入，才不會混到前一天的漲跌。
 * 清單裡沒有的代號（例如已經下市）略過。
 */
export function latestStocks(
  quotes: QuotesFile,
  find: (code: string) => Stock | undefined,
): MarketDay {
  const date = Object.values(quotes).reduce((latest, [day]) => (day > latest ? day : latest), '')
  const rows = Object.entries(quotes).flatMap(([code, [day, close, change, volume, amount]]) => {
    const stock = find(code)
    if (!stock || day !== date) return []
    const reference = change === null ? 0 : close - change
    const percent = reference > 0 ? (change! / reference) * 100 : null
    return [{ stock, close, percent, volume, amount }]
  })
  return { date, rows }
}

/** 漲跌幅相同時，成交金額大的在前面。不計漲跌的（例如除權息日）排最後 */
export function sortStocks(rows: RankedStock[], id: RankingId): RankedStock[] {
  if (id === 'amount' || id === 'volume') return rows.toSorted((a, b) => b[id] - a[id])
  const direction = id === 'up' ? 1 : -1
  const valueOf = ({ percent }: RankedStock) => (percent === null ? -Infinity : percent * direction)
  return rows.toSorted((a, b) =>
    valueOf(a) === valueOf(b) ? b.amount - a.amount : valueOf(b) - valueOf(a),
  )
}

/**
 * 上市櫃公司的普通股，和證交所統計漲跌家數的範圍相同。
 * ETF、ETN、受益證券和特別股沒有產業，存託憑證有自己的分類。
 */
const isCompany = ({ kind, industry }: Stock) =>
  kind === 'stock' && industry !== undefined && industry !== '存託憑證'

/** 漲跌幅排行排除成交金額太小的股票，少數幾張就能拉動的漲跌沒有參考價值 */
const MINIMUM_AMOUNT = 10_000_000

/** 台股排行。ETF 等商品的漲跌和公司股票性質不同，漲跌幅排行只看公司股票 */
export function rankStocks(rows: RankedStock[], id: RankingId): RankedStock[] {
  if (id === 'amount' || id === 'volume') return sortStocks(rows, id)
  const direction = id === 'up' ? 1 : -1
  return sortStocks(
    rows.filter(
      ({ stock, percent, amount }) =>
        isCompany(stock) &&
        percent !== null &&
        percent * direction > 0 &&
        amount >= MINIMUM_AMOUNT,
    ),
    id,
  )
}

export interface Breadth {
  up: number
  flat: number
  down: number
  /** 除權息等沒有參考價，不計漲跌 */
  unknown: number
}

/** 上漲、平盤和下跌的公司各有幾家 */
export function countDirections(rows: RankedStock[]): Breadth {
  const count: Breadth = { up: 0, flat: 0, down: 0, unknown: 0 }
  for (const { stock, percent } of rows) {
    if (!isCompany(stock)) continue
    count[percent === null ? 'unknown' : percent > 0 ? 'up' : percent < 0 ? 'down' : 'flat'] += 1
  }
  return count
}
