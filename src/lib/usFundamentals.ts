// 美股的財報、EPS、除息日和 ETF 資料，來自 Alpha Vantage。只在本機版使用，公開版不能顯示。
import { createCache } from './cache.ts'
import { reportProblem } from './dataStatus.ts'
import { daysBefore } from './dates.ts'
import type { DividendRecord } from './dividends.ts'
import { quarterIndex, type Valuation } from './fundamentals.ts'
import { requestLocalApi } from './localApi.ts'
import type { DailyPrice } from './prices.ts'
import type { UpcomingDividend } from './siteFiles.ts'
import {
  toFinancials,
  type BalanceSheet,
  type FinancialQuarter,
  type IncomeStatement,
} from './statements.ts'

type Cells = Record<string, string | undefined>

/** 沒有揭露的項目是文字 None */
function numberOf(text: string | undefined): number | null {
  const value = Number(text)
  return text === undefined || text.trim() === '' || !Number.isFinite(value) ? null : value
}

/** 閏年的 2 月 29 日改成 28 日，才能和其他年度的同一季比較 */
const quarterEnd = (date: string) => date.replace(/-02-29$/, '-02-28')

const cached = createCache<unknown>()

function load(name: string, code: string): Promise<unknown> {
  return cached(`${name}/${code}`, async () => {
    const query = new URLSearchParams({ function: name, symbol: code })
    const { data, problem } = await requestLocalApi<{ data: unknown; problem?: string }>(`us?${query}`)
    if (problem) reportProblem(problem)
    return data
  })
}

export interface Earning {
  /** 該季最後一天 */
  date: string
  /** 公布日。這天之後才能用來計算本益比 */
  reported: string
  eps: number
}

/** 公司公布的調整後 EPS，已依股票分割調整。還沒公布的季度略過 */
export const parseEarnings = (data: { quarterlyEarnings?: Cells[] }): Earning[] =>
  (data.quarterlyEarnings ?? [])
    .flatMap(({ fiscalDateEnding: date, reportedDate: reported, reportedEPS }): Earning[] => {
      const eps = numberOf(reportedEPS)
      return date && reported && eps !== null ? [{ date: quarterEnd(date), reported, eps }] : []
    })
    .sort((a, b) => (a.date < b.date ? -1 : 1))

export const fetchUsEarnings = async (code: string) =>
  parseEarnings((await load('EARNINGS', code)) as { quarterlyEarnings?: Cells[] })

/** 每個交易日的本益比，只用當時已經公布的近四季 EPS */
export function toUsValuations(
  prices: DailyPrice[],
  earnings: Earning[],
  dividends: DividendRecord[],
  startDate: string,
): Valuation[] {
  const trailing = earnings.flatMap((item, index) => {
    const recent = earnings.slice(Math.max(0, index - 3), index + 1)
    const isYear = recent.length === 4 && quarterIndex(item.date) - quarterIndex(recent[0]!.date) === 3
    return isYear ? [{ reported: item.reported, eps: recent.reduce((sum, { eps }) => sum + eps, 0) }] : []
  })
  return prices
    .filter(({ date }) => date >= startDate)
    .map(({ date, close }) => {
      const eps = trailing.findLast(({ reported }) => reported < date)?.eps
      const yearAgo = daysBefore(date, 365)
      const paid = dividends.reduce(
        (sum, row) => (row.date > yearAgo && row.date <= date ? sum + row.value : sum),
        0,
      )
      return {
        date,
        per: eps !== undefined && eps > 0 ? close / eps : null,
        pbr: null,
        dividendYield: (paid / close) * 100,
      }
    })
}

interface Reports {
  quarterlyReports?: Cells[]
}

const byDate = <T extends { date: string }>(rows: T[]) => rows.sort((a, b) => (a.date < b.date ? -1 : 1))

export const parseUsIncome = ({ quarterlyReports = [] }: Reports): IncomeStatement[] =>
  byDate(
    quarterlyReports.map((row) => ({
      date: quarterEnd(row.fiscalDateEnding ?? ''),
      revenue: numberOf(row.totalRevenue),
      grossProfit: numberOf(row.grossProfit),
      operatingIncome: numberOf(row.operatingIncome),
      preTaxIncome: numberOf(row.incomeBeforeTax),
      netIncome: numberOf(row.netIncome),
      parentIncome: null,
    })),
  )

export const parseUsSheets = ({ quarterlyReports = [] }: Reports): BalanceSheet[] =>
  byDate(
    quarterlyReports.map((row) => ({
      date: quarterEnd(row.fiscalDateEnding ?? ''),
      assets: numberOf(row.totalAssets),
      liabilities: numberOf(row.totalLiabilities),
      equity: numberOf(row.totalShareholderEquity),
    })),
  )

export async function fetchUsFinancials(code: string): Promise<FinancialQuarter[]> {
  const [income, sheets] = await Promise.all([load('INCOME_STATEMENT', code), load('BALANCE_SHEET', code)])
  return toFinancials(parseUsIncome(income as Reports), parseUsSheets(sheets as Reports))
}

export interface UsDividend {
  /** 除息日 */
  date: string
  /** 發放日，還沒公布時是 null */
  paid: string | null
  /** 每股金額（美元） */
  amount: number
}

const dateOf = (text: string | undefined) => (text && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null)

/** 公司已經宣布、除息日在今天以後的股利，由近到遠 */
export const parseUpcomingDividends = ({ data = [] }: { data?: Cells[] }, today: string): UsDividend[] =>
  byDate(
    data.flatMap((row): UsDividend[] => {
      const date = dateOf(row.ex_dividend_date)
      const amount = numberOf(row.amount)
      if (!date || date < today || amount === null) return []
      return [{ date, paid: dateOf(row.payment_date), amount }]
    }),
  )

export const fetchUpcomingDividends = async (code: string, today: string) =>
  parseUpcomingDividends((await load('DIVIDENDS', code)) as { data?: Cells[] }, today)

/** 和台股的除權息預告使用相同的格式 */
export const toUpcoming = (code: string, name: string, { date, amount }: UsDividend): UpcomingDividend => ({
  code,
  name,
  date,
  kind: '息',
  cash: amount,
  stock: null,
  rights: null,
})

export interface UsEtfProfile {
  /** 每年的費用率（%） */
  fee: number | null
  /** 規模（美元） */
  assets: number | null
  dividendYield: number | null
  started: string | null
  holdings: { code: string; name: string; percent: number }[]
  sectors: { name: string; percent: number }[]
}

interface ProfileData {
  net_assets?: string
  net_expense_ratio?: string
  dividend_yield?: string
  inception_date?: string
  holdings?: Cells[]
  sectors?: Cells[]
}

const percentOf = (text: string | undefined) => {
  const value = numberOf(text)
  return value === null ? null : value * 100
}

const SECTOR_NAMES: Record<string, string> = {
  'INFORMATION TECHNOLOGY': '資訊科技',
  'COMMUNICATION SERVICES': '通訊服務',
  'CONSUMER DISCRETIONARY': '非必需消費',
  'CONSUMER STAPLES': '必需消費',
  HEALTHCARE: '醫療保健',
  'HEALTH CARE': '醫療保健',
  INDUSTRIALS: '工業',
  UTILITIES: '公用事業',
  MATERIALS: '原物料',
  ENERGY: '能源',
  FINANCIALS: '金融',
  'REAL ESTATE': '不動產',
}

export const parseEtfProfile = (data: ProfileData): UsEtfProfile => ({
  fee: percentOf(data.net_expense_ratio),
  assets: numberOf(data.net_assets),
  dividendYield: percentOf(data.dividend_yield),
  started: dateOf(data.inception_date),
  holdings: (data.holdings ?? []).flatMap(({ symbol = '', description = '', weight }) => {
    const percent = percentOf(weight)
    return percent === null ? [] : [{ code: symbol === 'n/a' ? '' : symbol.replace('-', '.'), name: description, percent }]
  }),
  sectors: (data.sectors ?? []).flatMap(({ sector = '', weight }) => {
    const percent = percentOf(weight)
    return percent ? [{ name: SECTOR_NAMES[sector.toUpperCase()] ?? sector, percent }] : []
  }),
})

export const fetchEtfProfile = async (code: string) =>
  parseEtfProfile((await load('ETF_PROFILE', code)) as ProfileData)
