// FinMind 的美股資料。本機版，以及打開 FinMind 開關的公開版才會載入。
import { daysBefore } from './dates.ts'
import { usIndustryName } from './industries.ts'
import { fetchRows, type RequestRows } from './finmind.ts'
import type { PriceRecord } from './prices.ts'
import type { Stock } from './stocks.ts'
import { US_ETFS } from './usEtfs.ts'

/** USStockPrice 的一筆資料。Close 已依股票分割調整，Adj_Close 另外還原現金股利 */
interface UsPriceRow {
  date: string
  Open: number
  High: number
  Low: number
  Close: number
  Adj_Close: number
  Volume: number
}

/** 來源沒有漲跌，用前一個交易日的收盤價計算 */
export function parseUsPrices(rows: UsPriceRow[]): PriceRecord[] {
  let previous: number | undefined
  return rows.map((row) => {
    const change = previous === undefined || !(row.Close > 0) ? 0 : row.Close - previous
    if (row.Close > 0) previous = row.Close
    return {
      date: row.date.slice(0, 10),
      open: row.Open,
      high: row.High,
      low: row.Low,
      close: row.Close,
      volume: row.Volume,
      change,
      adjClose: row.Adj_Close,
    }
  })
}

/** 波克夏 B 股等不同股別，常見寫法是 BRK.B，FinMind 的清單是 BRK/B，查股價要用 BRK-B */
const toPriceCode = (code: string) => code.replace('.', '-')

export const fetchUsPrices = async (code: string, startDate: string, request?: RequestRows) =>
  parseUsPrices(await fetchRows<UsPriceRow>('USStockPrice', toPriceCode(code), startDate, request))

/** USStockInfo 的一筆資料，每次更新都會多一筆 */
interface UsInfoRow {
  date: string
  stock_id: string
  stock_name: string
  Subsector: string
}

/** 清單每天更新，超過這麼久沒有更新的代號多半已經下市 */
const LISTED_WITHIN_DAYS = 30

const INDEX_NAMES: Record<string, string> = {
  '^GSPC': 'S&P 500 指數',
  '^IXIC': '那斯達克綜合指數',
  '^DJI': '道瓊工業指數',
  '^SOX': '費城半導體指數',
  '^VIX': 'VIX 波動率指數',
}

/** 來源的名稱沒有寫股別，補上才分得出來 */
const NAMES: Record<string, string> = {
  ...INDEX_NAMES,
  'BRK.A': '波克夏 A 股',
  'BRK.B': '波克夏 B 股',
}

/** 每個代號只留最新一筆，略過已經下市的，並使用內建的 ETF 名稱 */
export function parseUsStocks(rows: UsInfoRow[]): Stock[] {
  const newest = rows.reduce((date, row) => (row.date > date ? row.date : date), '')
  const cutoff = newest && daysBefore(newest, LISTED_WITHIN_DAYS)
  const latest = new Map<string, UsInfoRow>()
  for (const row of rows) {
    const known = latest.get(row.stock_id)
    if (!known || known.date <= row.date) latest.set(row.stock_id, row)
  }
  const listed = [...latest.values()].filter(
    ({ stock_id: code, date }) => date >= cutoff || code in INDEX_NAMES,
  )
  const stocks = new Map(
    listed.map((item): [string, Stock] => {
      const row = { ...item, stock_id: item.stock_id.replace('/', '.') }
      const isEtf = row.Subsector === 'ETF'
      const hasIndustry = !isEtf && row.Subsector !== '' && row.Subsector !== 'n/a'
      return [
        row.stock_id,
        {
          code: row.stock_id,
          name: NAMES[row.stock_id] ?? shortName(row.stock_name),
          market: 'us',
          kind: isEtf ? 'etf' : 'stock',
          ...(hasIndustry && { industry: usIndustryName(row.Subsector) }),
        },
      ]
    }),
  )
  for (const [code, name] of US_ETFS) stocks.set(code, { code, name, market: 'us', kind: 'etf' })
  return [...stocks.values()].sort((a, b) => (a.code < b.code ? -1 : 1))
}

/** 去掉「Common Stock」這類每檔都有的文字，清單才放得下 */
const shortName = (name: string) =>
  name
    .replace(
      /\s+(Class [A-Z] )?(Common Stock|Common Shares|Ordinary Shares?|American Depositary Shares?|Capital Stock).*$/i,
      (_, share: string | undefined) => (share ? ` ${share.trim()}` : ''),
    )
    .trim() || name

export const fetchUsStocks = async () =>
  parseUsStocks(await fetchRows<UsInfoRow>('USStockInfo', '', '2000-01-01'))
