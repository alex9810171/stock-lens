import { industryName } from './industries.ts'
import { isTwEtf, isUsCode, MARKET_NAMES, type Market, type StockKind } from './markets.ts'
import type { StockListFile } from './siteFiles.ts'

export interface Stock {
  code: string
  name: string
  market: Market
  kind: StockKind
  /** 產業名稱。ETF 和部分股票沒有 */
  industry?: string
}

export interface StockList {
  /** 台股清單的日期 */
  date: string
  stocks: Stock[]
}

export const toStocks = (file: StockListFile): Stock[] =>
  (['twse', 'tpex'] as const).flatMap((market) =>
    file[market].map(([code, name, industry]): Stock => {
      const named = industryName(industry)
      return {
        code,
        name,
        market,
        kind: isTwEtf(code) ? 'etf' : 'stock',
        ...(named && { industry: named }),
      }
    }),
  )

export async function loadStockList(signal: AbortSignal): Promise<StockList> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/stocks.json`, { signal })
  if (!response.ok) throw new Error(`股票清單載入失敗（HTTP ${response.status}）`)
  const file: StockListFile = await response.json()
  return { date: file.date, stocks: toStocks(file) }
}

/** 清單裡沒有這一檔時（例如剛上市），仍然可以用代號查詢 */
export const unknownStock = (code: string): Stock => ({
  code,
  name: code,
  market: isUsCode(code) ? 'us' : 'twse',
  kind: isTwEtf(code) ? 'etf' : 'stock',
})

/** 搜尋結果的標籤，例如「上市 ETF」 */
export const marketLabel = ({ market, kind }: Pick<Stock, 'market' | 'kind'>) =>
  `${MARKET_NAMES[market]}${kind === 'etf' ? ' ETF' : ''}`

const normalize = (text: string) => text.trim().toUpperCase().replaceAll('臺', '台')

/** 依代號或名稱搜尋。完全相符排最前面，其次是開頭相符，最後是名稱包含。 */
export function searchStocks<T extends Pick<Stock, 'code' | 'name'>>(
  stocks: T[],
  query: string,
  limit = 8,
): T[] {
  const keyword = normalize(query)
  if (!keyword) return []
  const groups: [T[], T[], T[]] = [[], [], []]
  for (const stock of stocks) {
    const name = normalize(stock.name)
    if (stock.code === keyword || name === keyword) groups[0].push(stock)
    else if (stock.code.startsWith(keyword) || name.startsWith(keyword)) groups[1].push(stock)
    else if (name.includes(keyword)) groups[2].push(stock)
  }
  return groups.flat().slice(0, limit)
}
