// FinMind 的查詢方式、欄位名稱和資料特例都集中在這裡，只有 market.ts 和 scripts/save-history.ts 會使用。
import { createCache } from './cache.ts'
import { ReportedError, reportProblem } from './dataStatus.ts'
import { toDividendKind, type DividendRecord, type SplitRecord } from './dividends.ts'
import {
  quarterIndex,
  type EpsRecord,
  type MonthlyRevenue,
  type Valuation,
} from './fundamentals.ts'
import type { InstitutionalDay } from './institutional.ts'
import type { RatePoint } from './portfolioHistory.ts'
import type { PriceRecord } from './prices.ts'
import { IS_LOCAL } from './source.ts'
import type { MarginDay } from './margin.ts'
import type { BalanceSheet, IncomeStatement } from './statements.ts'

const API = 'https://api.finmindtrade.com/api/v4/data'

/** 本機版改由開發伺服器查詢並存檔，見 scripts/local-service.ts */
const LOCAL_API = '/api/finmind'

// 同一次瀏覽期間不重複查詢，節省每小時 300 次的額度
const cached = createCache<unknown[]>()
const requestOnce: RequestRows = (url) =>
  cached(url, () => (IS_LOCAL ? requestLocal(url.replace(API, LOCAL_API)) : requestRows(url)))

/** 送出查詢並取得資料。網頁使用 requestOnce，批次下載時改用會控制速度的版本。 */
export type RequestRows = (url: string) => Promise<unknown[]>

/** code 留空代表整個市場 */
export function fetchRows<Row>(
  dataset: string,
  code: string,
  startDate: string,
  request: RequestRows = requestOnce,
): Promise<Row[]> {
  const query = { dataset, ...(code && { data_id: code }), start_date: startDate }
  return request(`${API}?${new URLSearchParams(query)}`) as Promise<Row[]>
}

/** 向本機資料服務查詢。查詢次數用完但有存檔時，仍然會拿到資料，並在畫面上方說明原因 */
async function requestLocal(url: string): Promise<unknown[]> {
  const response = await fetch(url).catch((error: unknown) => {
    throw new Error('連不到本機資料服務，請確認 start.cmd 的視窗還開著。', { cause: error })
  })
  if (!response.headers.get('Content-Type')?.includes('json')) {
    throw new Error('本機資料服務沒有啟動。請關閉 start.cmd 的視窗，再重新執行一次。')
  }
  const body = (await response.json()) as { rows?: unknown[]; problem?: string; error?: string }
  if (!response.ok || !body.rows) {
    const message = body.error ?? `資料載入失敗（HTTP ${response.status}）。`
    if (response.status !== 429) throw new Error(message)
    reportProblem(message)
    throw new ReportedError(message)
  }
  reportProblem(body.problem ?? null)
  return body.rows
}

async function requestRows(url: string): Promise<unknown[]> {
  try {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`FinMind 回應錯誤（HTTP ${response.status}）。`)

    const body = (await response.json()) as { data?: unknown }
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

export const parsePrices = (rows: PriceRow[]): PriceRecord[] =>
  rows.map((row) => ({
    date: row.date,
    open: row.open,
    high: row.max,
    low: row.min,
    close: row.close,
    volume: row.Trading_Volume,
    change: row.spread,
  }))

export const fetchPrices = async (code: string, startDate: string, request?: RequestRows) =>
  parsePrices(await fetchRows<PriceRow>('TaiwanStockPrice', code, startDate, request))

/** 大盤和類股指數也在 TaiwanStockPrice，另外有成交金額 */
interface IndexRow extends PriceRow {
  Trading_money: number
}

/** 指數一天最多漲跌 10%，超過就是資料有誤 */
const INDEX_LIMIT = 0.105

/**
 * 類股指數有少數幾天的價格是錯的，例如 2025-06-11 半導體寫成 1531.87，證交所是 643.65。
 * 前後兩天的漲跌都和這一天的收盤對不上，就略過這一天。
 * 指數的 volume 放成交金額，因為各檔股價差很多，股數加起來沒有意義。
 */
export function parseIndexPrices(rows: IndexRow[]): PriceRecord[] {
  const agrees = (before: IndexRow | undefined, after: IndexRow | undefined) =>
    before !== undefined &&
    after !== undefined &&
    Math.abs(after.close - after.spread - before.close) <= 0.02
  let last: IndexRow | undefined
  const kept = rows.filter((row, index) => {
    const isLast = index === rows.length - 1
    const isClose = !last || Math.abs(row.close / last.close - 1) < INDEX_LIMIT
    // 最新一天還沒有隔天可以核對，只看幅度是否合理
    const isValid = agrees(rows[index - 1], row) || agrees(row, rows[index + 1]) || (isLast && isClose)
    if (isValid) last = row
    return isValid
  })
  return parsePrices(kept).map((price, index) => ({ ...price, volume: kept[index]!.Trading_money }))
}

export const fetchIndexPrices = async (code: string, startDate: string, request?: RequestRows) =>
  parseIndexPrices(await fetchRows<IndexRow>('TaiwanStockPrice', code, startDate, request))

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

export const fetchValuations = async (code: string, startDate: string, request?: RequestRows) =>
  parseValuations(await fetchRows<ValuationRow>('TaiwanStockPER', code, startDate, request))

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

export const fetchMonthlyRevenue = async (code: string, startDate: string, request?: RequestRows) =>
  parseMonthlyRevenue(await fetchRows<RevenueRow>('TaiwanStockMonthRevenue', code, startDate, request))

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
export function parseQuarterlyEps(rows: StatementRow[]): EpsRecord[] {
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

/** 損益表的項目在 FinMind 的名稱。公司適用的會計格式不同，依序採用第一個有的名稱 */
const STATEMENT_ITEMS: Record<Exclude<keyof IncomeStatement, 'date'>, string[]> = {
  revenue: ['Revenue'],
  grossProfit: ['GrossProfit'],
  operatingIncome: ['OperatingIncome'],
  preTaxIncome: ['PreTaxIncome'],
  // 金控、銀行和保險業的名稱少一個 s
  netIncome: ['IncomeAfterTaxes', 'IncomeAfterTax'],
  parentIncome: ['EquityAttributableToOwnersOfParent'],
}

/** 取出和單季 EPS 相同的季度，避免把半年報當成單季 */
export function parseStatements(rows: StatementRow[]): IncomeStatement[] {
  return parseQuarterlyEps(rows).map(({ date }) => {
    const items = new Map(
      rows.filter((row) => row.date === date).map(({ type, value }) => [type, value]),
    )
    const valueOf = (names: string[]) => {
      const name = names.find((candidate) => items.has(candidate))
      return name === undefined ? null : items.get(name)!
    }
    return {
      date,
      revenue: valueOf(STATEMENT_ITEMS.revenue),
      grossProfit: valueOf(STATEMENT_ITEMS.grossProfit),
      operatingIncome: valueOf(STATEMENT_ITEMS.operatingIncome),
      preTaxIncome: valueOf(STATEMENT_ITEMS.preTaxIncome),
      netIncome: valueOf(STATEMENT_ITEMS.netIncome),
      parentIncome: valueOf(STATEMENT_ITEMS.parentIncome),
    }
  })
}

const fetchStatementRows = (code: string, startDate: string, request?: RequestRows) =>
  fetchRows<StatementRow>('TaiwanStockFinancialStatements', code, startDate, request)

export const fetchQuarterlyEps = async (code: string, startDate: string, request?: RequestRows) =>
  parseQuarterlyEps(await fetchStatementRows(code, startDate, request))

/** EPS 和損益表來自同一次查詢 */
export async function fetchEarnings(code: string, startDate: string, request?: RequestRows) {
  const rows = await fetchStatementRows(code, startDate, request)
  return { eps: parseQuarterlyEps(rows), statements: parseStatements(rows) }
}

/** TaiwanStockBalanceSheet 和損益表的格式相同，每個項目各一筆 */
export function parseBalanceSheets(rows: StatementRow[]): BalanceSheet[] {
  const sheets = new Map<string, Map<string, number>>()
  for (const { date, type, value } of rows) {
    let items = sheets.get(date)
    if (!items) sheets.set(date, (items = new Map()))
    items.set(type, value)
  }
  return [...sheets]
    .map(([date, items]) => ({
      date,
      assets: items.get('TotalAssets') ?? null,
      liabilities: items.get('Liabilities') ?? null,
      equity: items.get('EquityAttributableToOwnersOfParent') ?? items.get('Equity') ?? null,
    }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
}

export const fetchBalanceSheets = async (code: string, startDate: string) =>
  parseBalanceSheets(await fetchRows<StatementRow>('TaiwanStockBalanceSheet', code, startDate))

export const fetchStatements = async (code: string, startDate: string) =>
  parseStatements(await fetchStatementRows(code, startDate))

/** TaiwanStockMarginPurchaseShortSale 的一筆資料，單位是張 */
interface MarginRow {
  date: string
  MarginPurchaseTodayBalance: number
  MarginPurchaseYesterdayBalance: number
  ShortSaleTodayBalance: number
  ShortSaleYesterdayBalance: number
}

export const parseMargin = (rows: MarginRow[]): MarginDay[] =>
  rows.map((row) => ({
    date: row.date,
    margin: row.MarginPurchaseTodayBalance,
    marginChange: row.MarginPurchaseTodayBalance - row.MarginPurchaseYesterdayBalance,
    short: row.ShortSaleTodayBalance,
    shortChange: row.ShortSaleTodayBalance - row.ShortSaleYesterdayBalance,
  }))

export const fetchMargin = async (code: string, startDate: string) =>
  parseMargin(await fetchRows<MarginRow>('TaiwanStockMarginPurchaseShortSale', code, startDate))

/** TaiwanStockDividendResult 的一筆資料 */
interface DividendRow {
  date: string
  before_price: number
  after_price: number
  stock_and_cache_dividend: number
  stock_or_cache_dividend: string
}

export const parseDividends = (rows: DividendRow[]): DividendRecord[] =>
  rows
    .map((row) => ({
      date: row.date,
      kind: toDividendKind(row.stock_or_cache_dividend),
      before: row.before_price,
      after: row.after_price,
      value: row.stock_and_cache_dividend,
    }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))

export const fetchDividends = async (code: string, startDate: string, request?: RequestRows) =>
  parseDividends(await fetchRows<DividendRow>('TaiwanStockDividendResult', code, startDate, request))

/** TaiwanExchangeRate 的一筆資料，來自臺灣銀行牌告匯率。沒有報價時是 -1 */
interface RateRow {
  date: string
  spot_buy: number
  spot_sell: number
}

/** 即期匯率的買賣中間價 */
export const parseRates = (rows: RateRow[]): RatePoint[] =>
  rows.flatMap(({ date, spot_buy: buy, spot_sell: sell }) =>
    buy > 0 && sell > 0 ? [{ date, rate: (buy + sell) / 2 }] : [],
  )

export const fetchRates = async (startDate: string) =>
  parseRates(await fetchRows<RateRow>('TaiwanExchangeRate', 'USD', startDate))

/** TaiwanStockSplitPrice 的一筆資料，包含分割、反分割和面額變更 */
interface SplitRow {
  date: string
  stock_id: string
  before_price: number
  after_price: number
}

export const parseSplits = (rows: SplitRow[], code: string): SplitRecord[] =>
  rows
    .filter((row) => row.stock_id === code)
    .map((row) => ({ date: row.date, before: row.before_price, after: row.after_price }))
    .sort((a, b) => (a.date < b.date ? -1 : 1))

/** 整個市場的紀錄不多，一次查完，每檔股票共用 */
export const fetchSplits = async (code: string, request?: RequestRows) =>
  parseSplits(await fetchRows<SplitRow>('TaiwanStockSplitPrice', '', '2000-01-01', request), code)

/** TaiwanStockCapitalReductionReferencePrice 的一筆資料。沒有 token 時只能逐檔查詢 */
interface ReductionRow {
  date: string
  ClosingPriceonTheLastTradingDay: number
  PostReductionReferencePrice: number
}

export const fetchReductions = async (code: string, startDate: string, request?: RequestRows) =>
  (
    await fetchRows<ReductionRow>('TaiwanStockCapitalReductionReferencePrice', code, startDate, request)
  ).map(
    (row): SplitRecord => ({
      date: row.date,
      before: row.ClosingPriceonTheLastTradingDay,
      after: row.PostReductionReferencePrice,
      isReduction: true,
    }),
  )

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

export const fetchInstitutional = async (code: string, startDate: string, request?: RequestRows) =>
  parseInstitutional(
    await fetchRows<InstitutionalRow>(
      'TaiwanStockInstitutionalInvestorsBuySell',
      code,
      startDate,
      request,
    ),
  )
