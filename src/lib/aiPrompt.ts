import { monthsBefore, periodLabel } from './dates.ts'
import {
  formatChange,
  formatGrowth,
  formatLots,
  formatMoney,
  formatNetLots,
  formatPercent,
  formatPrice,
  formatQuarter,
} from './format.ts'
import {
  summarize,
  withEpsGrowth,
  withRevenueGrowth,
  type MonthlyRevenue,
  type QuarterlyEps,
  type Valuation,
} from './fundamentals.ts'
import { INVESTORS, netSince, recentPeriods, type InstitutionalDay } from './institutional.ts'
import {
  adjustmentDates,
  changePercent,
  movingAverage,
  performanceSince,
  yearRange,
  type DailyPrice,
} from './prices.ts'
import { EPS_METHOD, SOURCE_NAME } from './source.ts'
import type { Stock } from './stocks.ts'

/** null 代表載入失敗，空陣列代表這檔股票沒有這項資料 */
export interface PromptData {
  prices: DailyPrice[] | null
  valuations: Valuation[] | null
  revenue: MonthlyRevenue[] | null
  eps: QuarterlyEps[] | null
  /** 公開的網站沒有這一項，這時是 undefined */
  institutional?: InstitutionalDay[] | null
}

/** 各項資料的名稱，也用在提示缺少哪一項 */
export const DATA_NAMES: Record<keyof PromptData, string> = {
  prices: '股價',
  valuations: '本益比',
  revenue: '月營收',
  eps: 'EPS',
  institutional: '三大法人買賣超',
}

const PRICE_DAYS = 20
const REVENUE_MONTHS = 12
const EPS_QUARTERS = 8
const INSTITUTIONAL_DAYS = 10

const titleOf = ({ name, code }: Stock) => `${name}（${code}）`

/** 在同一個 AI 對話裡追問，不重複附上數據 */
export const buildFollowUp = (stock: Stock, question: string) =>
  `關於台股「${titleOf(stock)}」，請根據前面提供的數據回答：

${question}

不要補充或推測沒有提供的數字，也不要提供買賣建議。
`

/** 把問題和數據整理成可以直接貼給 AI 的文字。數字都先算好，AI 只需要說明。 */
export function buildPrompt(
  stock: Stock,
  data: PromptData,
  today: string,
  question: string,
): string {
  const text = [
    `請根據下面的數據，用繁體中文回答關於台股「${titleOf(stock)}」的問題。

問題：${question}

要求：
- 只根據下面的數據說明，不要補充或推測沒有提供的數字。標示缺少的資料，請直接說明資料不足。
- 漲跌幅、年增率、均線和合計都已經算好，請直接引用，不要重新計算。
- 不要提供買賣建議、目標價或股價預測。
- 結尾註明各項資料的日期，並寫明「內容不構成投資建議」。

數據整理日期：${today}
資料來源：${SOURCE_NAME}，以臺灣證券交易所公告為準`,
    section('股價', data.prices, pricePart),
    section('本益比', data.valuations, valuationPart),
    section('月營收', data.revenue, revenuePart),
    section('EPS（每股盈餘）', data.eps, epsPart),
    ...(data.institutional === undefined
      ? []
      : [section('三大法人買賣超', data.institutional, (days) => institutionalPart(days, today))]),
  ].join('\n\n')
  // 畫面上用的是排版用的減號「−」，換成一般的負號，貼到其他工具比較不會誤判
  return `${text.replaceAll('−', '-')}\n`
}

function section<T>(title: string, rows: T[] | null, describe: (rows: T[]) => string): string {
  if (rows === null) return `## ${title}\n\n這項資料載入失敗，請說明缺少這項資料，不要推測。`
  if (rows.length === 0) return `## ${title}\n\n這檔股票目前沒有這項資料。可能是 ETF 沒有本益比、月營收和 EPS，或是資料累積的時間還不夠。`
  return `## ${title}\n\n${describe(rows)}`
}

const table = (headings: string[], rows: string[][]) =>
  [headings, headings.map(() => '---'), ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n')

function pricePart(prices: DailyPrice[]): string {
  const latest = prices.at(-1)!
  const closes = prices.map((price) => price.close)
  const averages = [5, 20, 60].map((period) => {
    const value = movingAverage(closes, period).at(-1) ?? null
    const gap = value === null ? null : (latest.close / value - 1) * 100
    return `- ${period} 日均線：${formatPrice(value)} 元，收盤價與均線相差 ${formatGrowth(gap)}`
  })
  const performance = [1, 3, 6, 12].map((months) => {
    const growth = performanceSince(prices, monthsBefore(latest.date, months))
    return `近 ${months} 個月 ${formatGrowth(growth)}`
  })

  const yearStart = monthsBefore(latest.date, 12)
  const year = periodLabel(prices[0]!.date, latest.date, 12)
  const { highest, lowest } = yearRange(prices)
  const adjustments = adjustmentDates(prices, yearStart)
  const recent = prices.slice(-PRICE_DAYS)
  const averageVolume = recent.reduce((sum, price) => sum + price.volume, 0) / recent.length

  return `資料日期：${latest.date}。單位為元，股價未還原除權息。

- 收盤價：${formatPrice(latest.close)} 元，${formatChange(latest.change, changePercent(latest))}
${averages.join('\n')}
- 漲跌幅：${performance.join('、')}
- ${year}最高 ${formatPrice(highest.high)} 元（${highest.date}），最低 ${formatPrice(lowest.low)} 元（${lowest.date}）
- 成交量：${formatLots(latest.volume)}，最近 ${recent.length} 個交易日平均 ${formatLots(averageVolume)}
- ${year}除權息或調整參考價的日期：${adjustments.join('、') || '無'}${
    adjustments.length > 0
      ? '。跨越這些日期的漲跌幅、均線和高低點，都包含股價調整的影響，不完全是市場漲跌'
      : ''
  }

最近 ${recent.length} 個交易日：

${table(
  ['日期', '開盤', '最高', '最低', '收盤', '漲跌幅', '成交量'],
  recent.map((price) => [
    price.date,
    formatPrice(price.open),
    formatPrice(price.high),
    formatPrice(price.low),
    formatPrice(price.close),
    price.change === null
      ? `不計（${price.adjusted ? '除權息' : '無參考價'}）`
      : formatGrowth(changePercent(price)),
    formatLots(price.volume),
  ]),
)}`
}

function valuationPart(rows: Valuation[]): string {
  const latest = rows.at(-1)!
  const range = summarize(rows.map((row) => row.per))
  return `資料日期：${latest.date}

- 本益比：${latest.per === null ? '目前沒有，通常是近四季合計虧損' : `${formatPrice(latest.per)} 倍`}
- 股價淨值比：${latest.pbr === null ? '沒有資料' : `${formatPrice(latest.pbr)} 倍`}
- 殖利率：${formatPercent(latest.dividendYield)}
- ${rows[0]!.date} 以來的本益比：${
    range
      ? `最低 ${formatPrice(range.min)}、中位數 ${formatPrice(range.median)}、最高 ${formatPrice(range.max)} 倍`
      : '這段期間都沒有本益比'
  }`
}

function revenuePart(rows: MonthlyRevenue[]): string {
  const months = withRevenueGrowth(rows).slice(-REVENUE_MONTHS)
  return `最新月份：${months.at(-1)!.month}。單位為新台幣。去年同月優先採用證交所公告，公司重編過時會和當時公布的不同。去年同月不是正數時不計算年增率。

${table(
  ['月份', '營收', '去年同月', '年增率'],
  months.map(({ month, revenue, previous, growth }) => [
    month,
    formatMoney(revenue),
    previous === undefined ? '—' : formatMoney(previous),
    formatGrowth(growth),
  ]),
)}`
}

function epsPart(rows: QuarterlyEps[]): string {
  const quarters = withEpsGrowth(rows).slice(-EPS_QUARTERS)
  // 有些季度算不出單季時，才需要另外列出累計
  const showCumulative = quarters.some(({ eps }) => eps === null)
  return `最新季度：${formatQuarter(quarters.at(-1)!.date)}。單位為元，${EPS_METHOD}，去年同季不是正數時不計算年增率。${
    showCumulative
      ? '「當年累計」是從年初到該季的合計，不是單季。單季寫「—」代表資料累積的時間還不夠，算不出來，請不要用累計推測。'
      : ''
  }

${table(
  ['季度', '單季 EPS', '年增率', '近四季合計', ...(showCumulative ? ['當年累計'] : [])],
  quarters.map(({ date, eps, growth, trailing, cumulative }) => [
    formatQuarter(date),
    formatPrice(eps),
    formatGrowth(growth),
    formatPrice(trailing),
    ...(showCumulative ? [formatPrice(cumulative)] : []),
  ]),
)}`
}

function institutionalPart(days: InstitutionalDay[], today: string): string {
  const headings = INVESTORS.map(({ label }) => label)
  const recent = days.slice(-INSTITUTIONAL_DAYS)
  return `最新資料：${days.at(-1)!.date}。單位為張，正數是買超，負數是賣超。沒有列出的日期，通常是當天三大法人沒有買賣。

期間合計：

${table(
  ['期間', ...headings],
  recentPeriods(today).map(({ label, start }) => [
    `${label}（${start} 起）`,
    ...INVESTORS.map(({ key }) => formatNetLots(netSince(days, key, start))),
  ]),
)}

最近 ${recent.length} 筆：

${table(
  ['日期', ...headings],
  recent.map((day) => [day.date, ...INVESTORS.map(({ key }) => formatNetLots(day[key]))]),
)}`
}
