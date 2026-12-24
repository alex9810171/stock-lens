// FinMind 的查詢方式、欄位名稱和資料特例都集中在這裡，換資料來源時不影響其他檔案。
import type { DailyPrice } from './prices.ts'

const API = 'https://api.finmindtrade.com/api/v4/data'

// 同一次瀏覽期間不重複查詢，節省每小時 300 次的額度
const cache = new Map<string, unknown[]>()

async function fetchRows<Row>(
  dataset: string,
  code: string,
  startDate: string,
  signal: AbortSignal,
): Promise<Row[]> {
  const url = `${API}?${new URLSearchParams({ dataset, data_id: code, start_date: startDate })}`
  const cached = cache.get(url)
  if (cached) return cached as Row[]

  try {
    const response = await fetch(url, { signal })
    if (response.status === 402) {
      throw new Error('FinMind 每小時的查詢次數已用完，請稍後再試。')
    }
    if (!response.ok) throw new Error(`FinMind 回應錯誤（HTTP ${response.status}）。`)

    const body: { data?: Row[] } = await response.json()
    if (!Array.isArray(body.data)) throw new Error('FinMind 回傳的資料格式不正確。')
    if (body.data.length > 0) cache.set(url, body.data)
    return body.data
  } catch (error) {
    // fetch 連線失敗時丟出 TypeError，原始訊息是英文
    if (error instanceof TypeError) {
      throw new Error('無法連線到 FinMind，請檢查網路。', { cause: error })
    }
    throw error
  }
}

/** TaiwanStockPrice 的一筆資料 */
interface PriceRow {
  date: string
  Trading_Volume: number
  open: number
  max: number
  min: number
  close: number
  spread: number
}

export function parseDailyPrices(rows: PriceRow[]): DailyPrice[] {
  const prices: DailyPrice[] = []
  for (const row of rows) {
    // 沒有成交價的日子，四個價格都是 0，畫出來會變成跌到 0 元
    if (!(row.open > 0 && row.max > 0 && row.min > 0 && row.close > 0)) continue
    const previousClose = prices.at(-1)?.close
    // 除權息日的 spread 固定是 0，但收盤價和前一日不同，不能當成平盤
    const missingReference = row.spread === 0 && row.close !== previousClose
    prices.push({
      date: row.date,
      open: row.open,
      high: row.max,
      low: row.min,
      close: row.close,
      volume: row.Trading_Volume,
      change: missingReference ? null : row.spread,
    })
  }
  return prices
}

export async function fetchDailyPrices(
  code: string,
  startDate: string,
  signal: AbortSignal,
): Promise<DailyPrice[]> {
  return parseDailyPrices(await fetchRows<PriceRow>('TaiwanStockPrice', code, startDate, signal))
}
