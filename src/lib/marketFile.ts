import { createCache } from './cache.ts'
import type { IndexCells, MarketFile, QuotesFile } from './siteFiles.ts'
import type { Stock } from './stocks.ts'

const cached = createCache<MarketFile>()

/** 大盤、類股和除權息預告。沒有檔案時丟出錯誤 */
export const loadMarketFile = () =>
  cached('market', async () => {
    const response = await fetch(`${import.meta.env.BASE_URL}data/market.json`)
    if (!response.ok || !response.headers.get('Content-Type')?.includes('json')) {
      throw new Error('還沒有大盤資料，請稍後再試。')
    }
    return response.json()
  })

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

/** 漲跌幅排行排除成交金額太小的股票，少數幾張就能拉動的漲跌沒有參考價值 */
const MINIMUM_AMOUNT = 10_000_000

/**
 * 排行只用同一天的資料：最新交易日沒有成交的股票不列入。
 * ETF 的漲跌和個股性質不同，漲跌幅排行只看個股。
 */
export function rankStocks(
  quotes: QuotesFile,
  find: (code: string) => Stock | undefined,
  id: RankingId,
  limit = 10,
): { date: string; rows: RankedStock[] } {
  const date = Object.values(quotes).reduce((latest, [day]) => (day > latest ? day : latest), '')
  const rows = Object.entries(quotes).flatMap(([code, [day, close, change, volume, amount]]) => {
    const stock = find(code)
    if (!stock || day !== date) return []
    const reference = change === null ? 0 : close - change
    const percent = reference > 0 ? (change! / reference) * 100 : null
    return [{ stock, close, percent, volume, amount }]
  })
  if (id === 'amount' || id === 'volume') {
    return { date, rows: rows.sort((a, b) => b[id] - a[id]).slice(0, limit) }
  }
  const direction = id === 'up' ? 1 : -1
  return {
    date,
    rows: rows
      .filter(
        ({ stock, percent, amount }) =>
          stock.kind === 'stock' && percent !== null && percent * direction > 0 && amount >= MINIMUM_AMOUNT,
      )
      .sort((a, b) => (b.percent! - a.percent!) * direction || b.amount - a.amount)
      .slice(0, limit),
  }
}
