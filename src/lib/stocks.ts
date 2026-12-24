export interface Stock {
  code: string
  name: string
}

export interface StockList {
  date: string
  stocks: Stock[]
}

export async function loadStockList(signal: AbortSignal): Promise<StockList> {
  const response = await fetch(`${import.meta.env.BASE_URL}data/stocks.json`, { signal })
  if (!response.ok) throw new Error(`股票清單載入失敗（HTTP ${response.status}）`)
  const list: { date: string; stocks: [string, string][] } = await response.json()
  return { date: list.date, stocks: list.stocks.map(([code, name]) => ({ code, name })) }
}

const normalize = (text: string) => text.trim().toUpperCase().replaceAll('臺', '台')

/** 依代號或名稱搜尋。完全相符排最前面，其次是開頭相符，最後是名稱包含。 */
export function searchStocks(stocks: Stock[], query: string, limit = 8): Stock[] {
  const keyword = normalize(query)
  if (!keyword) return []
  const groups: [Stock[], Stock[], Stock[]] = [[], [], []]
  for (const stock of stocks) {
    const name = normalize(stock.name)
    if (stock.code === keyword || name === keyword) groups[0].push(stock)
    else if (stock.code.startsWith(keyword) || name.startsWith(keyword)) groups[1].push(stock)
    else if (name.includes(keyword)) groups[2].push(stock)
  }
  return groups.flat().slice(0, limit)
}
