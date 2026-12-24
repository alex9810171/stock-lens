// FinMind 的查詢方式、欄位名稱和資料特例都集中在這裡，換資料來源時不影響其他檔案。
import {
  quarterIndex,
  type MonthlyRevenue,
  type QuarterlyEps,
  type Valuation,
} from './fundamentals.ts'
import type { InstitutionalDay } from './institutional.ts'
import type { DailyPrice } from './prices.ts'

const API = 'https://api.finmindtrade.com/api/v4/data'

// 同一次瀏覽期間不重複查詢，節省每小時 300 次的額度。
// 存的是 Promise，所以同時發出的相同查詢也只會送出一次。
const cache = new Map<string, Promise<unknown[]>>()

function fetchRows<Row>(dataset: string, code: string, startDate: string): Promise<Row[]> {
  const url = `${API}?${new URLSearchParams({ dataset, data_id: code, start_date: startDate })}`
  let rows = cache.get(url)
  if (!rows) {
    rows = requestRows(url)
    cache.set(url, rows)
    // 失敗的結果不保留，按「重新載入」時才會再查詢
    rows.catch(() => cache.delete(url))
  }
  return rows as Promise<Row[]>
}

async function requestRows(url: string): Promise<unknown[]> {
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`FinMind 回應錯誤（HTTP ${response.status}）。`)

    const body: { data?: unknown } = await response.json()
    if (!Array.isArray(body.data)) throw new Error('FinMind 回傳的資料格式不正確。')
    return body.data
  } catch (error) {
    // 查詢次數用完時，FinMind 的 402 回應沒有 CORS 標頭，瀏覽器會擋下並丟出 TypeError，
    // 和斷線無法區分，所以兩種可能都要說明
    if (error instanceof TypeError) {
      throw new Error(
        '拿不到 FinMind 的資料。可能是每小時 300 次的查詢次數已用完，或是網路中斷，請稍後再試。',
        { cause: error },
      )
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
  let followsGap = true
  for (const row of rows) {
    // 沒有成交價的日子，四個價格都是 0，畫出來會變成跌到 0 元
    if (!(row.open > 0 && row.max > 0 && row.min > 0 && row.close > 0)) {
      followsGap = true
      continue
    }
    const previousClose = prices.at(-1)?.close
    // 除權息日，以及前一天沒有成交價時，spread 都固定是 0。收盤價有變動就不能當成平盤
    const missingReference = row.spread === 0 && row.close !== previousClose
    // 參考價和前一日收盤價不同，就是除權息或分割。前一天沒有成交價時無法判斷
    const adjusted =
      !followsGap &&
      previousClose !== undefined &&
      Math.abs(row.close - row.spread - previousClose) > 0.011
    prices.push({
      date: row.date,
      open: row.open,
      high: row.max,
      low: row.min,
      close: row.close,
      volume: row.Trading_Volume,
      change: missingReference ? null : row.spread,
      adjusted,
    })
    followsGap = false
  }
  return prices
}

export const fetchDailyPrices = async (code: string, startDate: string) =>
  parseDailyPrices(await fetchRows<PriceRow>('TaiwanStockPrice', code, startDate))

/** TaiwanStockPER 的一筆資料 */
interface ValuationRow {
  date: string
  PER: number
  PBR: number
  dividend_yield: number
}

// 虧損的公司沒有本益比，證交所留空，FinMind 則填 0
export const parseValuations = (rows: ValuationRow[]): Valuation[] =>
  rows.map((row) => ({
    date: row.date,
    per: row.PER > 0 ? row.PER : null,
    pbr: row.PBR > 0 ? row.PBR : null,
    dividendYield: row.dividend_yield,
  }))

export const fetchValuations = async (code: string, startDate: string) =>
  parseValuations(await fetchRows<ValuationRow>('TaiwanStockPER', code, startDate))

/** TaiwanStockMonthRevenue 的一筆資料 */
interface RevenueRow {
  revenue: number
  revenue_year: number
  revenue_month: number
}

// date 欄位是公布的月份，比營收所屬月份晚一個月，所以不使用
export const parseMonthlyRevenue = (rows: RevenueRow[]): MonthlyRevenue[] =>
  rows.map((row) => ({
    month: `${row.revenue_year}-${String(row.revenue_month).padStart(2, '0')}`,
    revenue: row.revenue,
  }))

export const fetchMonthlyRevenue = async (code: string, startDate: string) =>
  parseMonthlyRevenue(await fetchRows<RevenueRow>('TaiwanStockMonthRevenue', code, startDate))

/** TaiwanStockFinancialStatements 的一筆資料，每個會計項目各一筆 */
interface StatementRow {
  date: string
  type: string
  value: number
}

/**
 * 取出最近一段連續的單季 EPS。
 * 有些公司上市前只公布半年報，這時標示為第二季或第四季的數值其實是半年合計。
 * 所以遇到缺季就從缺口之後開始，而且開頭若是第二季或第四季也不採用。
 */
export function parseQuarterlyEps(rows: StatementRow[]): QuarterlyEps[] {
  const quarters = rows
    .filter((row) => row.type === 'EPS')
    .map((row) => ({ date: row.date, eps: row.value }))
  const start = quarters.findLastIndex(
    ({ date }, index) =>
      index === 0 || quarterIndex(date) !== quarterIndex(quarters[index - 1]!.date) + 1,
  )
  const run = quarters.slice(Math.max(start, 0))
  const mayBeHalfYear = run[0] !== undefined && quarterIndex(run[0].date) % 2 === 0
  return mayBeHalfYear ? run.slice(1) : run
}

export const fetchQuarterlyEps = async (code: string, startDate: string) =>
  parseQuarterlyEps(await fetchRows<StatementRow>('TaiwanStockFinancialStatements', code, startDate))

/** TaiwanStockInstitutionalInvestorsBuySell 的一筆資料，每天每種法人各一筆 */
interface InstitutionalRow {
  date: string
  name: string
  buy: number
  sell: number
}

const INVESTOR_GROUPS: Record<string, 'foreign' | 'trust' | 'dealer'> = {
  Foreign_Investor: 'foreign',
  Foreign_Dealer_Self: 'foreign',
  Investment_Trust: 'trust',
  Dealer_self: 'dealer',
  Dealer_Hedging: 'dealer',
}

export function parseInstitutional(rows: InstitutionalRow[]): InstitutionalDay[] {
  const days = new Map<string, InstitutionalDay>()
  for (const row of rows) {
    const group = INVESTOR_GROUPS[row.name]
    if (!group) continue
    const day = days.get(row.date) ?? { date: row.date, foreign: 0, trust: 0, dealer: 0, total: 0 }
    const net = row.buy - row.sell
    day[group] += net
    day.total += net
    days.set(row.date, day)
  }
  return [...days.values()]
}

export const fetchInstitutional = async (code: string, startDate: string) =>
  parseInstitutional(
    await fetchRows<InstitutionalRow>('TaiwanStockInstitutionalInvestorsBuySell', code, startDate),
  )
