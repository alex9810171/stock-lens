import { monthsBefore, periodLabel } from './dates.ts'
import { dividendsBetween, type DividendRecord } from './dividends.ts'
import {
  formatChange,
  formatGrowth,
  formatAmount,
  formatMoney,
  formatNetLots,
  formatPercent,
  formatPrice,
  formatQuarter,
  formatSignedAmount,
  formatVolume,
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
import { shortRatio, type MarginDay } from './margin.ts'
import { isUsCode, lotSizeOf, unitOf } from './markets.ts'
import { dividendGain, type EtfRow } from './etf.ts'
import { trailingYield, type PeriodId } from './performance.ts'
import type { Holding, Totals } from './portfolio.ts'
import {
  adjustmentDates,
  isSplitAdjusted,
  changePercent,
  movingAverage,
  performanceSince,
  yearRange,
  type DailyPrice,
} from './prices.ts'
import { EPS_METHOD, SOURCE_NAME, US_EPS_METHOD } from './source.ts'
import type { FinancialQuarter } from './statements.ts'
import type { Stock } from './stocks.ts'

/** null 代表載入失敗，空陣列代表這檔股票沒有這項資料，undefined 代表不附上這一項 */
export interface PromptData {
  prices: DailyPrice[] | null
  valuations?: Valuation[] | null
  revenue?: MonthlyRevenue[] | null
  eps?: QuarterlyEps[] | null
  institutional?: InstitutionalDay[] | null
  dividends?: DividendRecord[] | null
  margin?: MarginDay[] | null
  financials?: FinancialQuarter[] | null
  /** ETF 的淨值、費用和持股，每項一行 */
  profile?: string[] | null
}

/** 各項資料的名稱，也用在提示缺少哪一項 */
export const DATA_NAMES: Record<keyof PromptData, string> = {
  prices: '股價',
  valuations: '本益比',
  revenue: '月營收',
  eps: 'EPS',
  institutional: '三大法人買賣超',
  dividends: '除權息',
  margin: '融資融券',
  financials: '財報',
  profile: 'ETF 資料',
}

const PRICE_DAYS = 20
const REVENUE_MONTHS = 12
const EPS_QUARTERS = 8
const INSTITUTIONAL_DAYS = 10

type Named = Pick<Stock, 'code' | 'name'>
const titleOf = ({ name, code }: Named) => `${name}（${code}）`
const marketOf = ({ code }: Named) => (isUsCode(code) ? '美股' : '台股')

/** 每一種提示都相同的要求 */
const RULES = `要求：
- 只根據下面的數據說明，不要補充或推測沒有提供的數字。標示缺少的資料，請直接說明資料不足。
- 漲跌幅、年增率、均線和合計都已經算好，請直接引用，不要重新計算。
- 不要提供買賣建議、目標價或股價預測。
- 結尾註明各項資料的日期，並寫明「內容不構成投資建議」。`

/** 畫面上用的是排版用的減號「−」，換成一般的負號，貼到其他工具比較不會誤判 */
const finish = (parts: string[]) => `${parts.join('\n\n').replaceAll('−', '-')}\n`

const followUp = (subject: string, question: string) =>
  `關於${subject}，請根據前面提供的數據回答：

${question}

不要補充或推測沒有提供的數字，也不要提供買賣建議。
`

/** 在同一個 AI 對話裡追問，不重複附上數據 */
export const buildFollowUp = (stock: Named, question: string) =>
  followUp(`${marketOf(stock)}「${titleOf(stock)}」`, question)

/** 把問題和數據整理成可以直接貼給 AI 的文字。數字都先算好，AI 只需要說明。 */
export function buildPrompt(
  stock: Named,
  data: PromptData,
  today: string,
  question: string,
): string {
  const isUs = isUsCode(stock.code)
  const optional = <T>(title: string, rows: T[] | null | undefined, describe: (rows: T[]) => string) =>
    rows === undefined ? [] : [section(title, rows, describe)]
  return finish([
    `請根據下面的數據，用繁體中文回答關於${marketOf(stock)}「${titleOf(stock)}」的問題。

問題：${question}

${RULES}

數據整理日期：${today}
資料來源：${isUs ? `FinMind${data.eps || data.financials || data.profile ? '、Alpha Vantage' : ''}` : `${SOURCE_NAME}，以臺灣證券交易所和證券櫃檯買賣中心公告為準`}`,
    section('股價', data.prices, (prices) => pricePart(prices, stock)),
    ...optional('本益比', data.valuations, valuationPart),
    ...optional('月營收', data.revenue, revenuePart),
    ...optional('EPS（每股盈餘）', data.eps, (rows) => epsPart(rows, stock)),
    ...optional('財報', data.financials, (rows) => financialPart(rows, isUs)),
    ...optional('ETF 資料', data.profile, (lines) => lines.map((line) => `- ${line}`).join('\n')),
    ...optional('三大法人買賣超', data.institutional, (days) => institutionalPart(days, today)),
    ...optional('融資融券', data.margin, marginPart),
    ...optional('除權息', data.dividends, (rows) => dividendPart(rows, data.prices ?? [], stock)),
  ])
}

function section<T>(title: string, rows: T[] | null, describe: (rows: T[]) => string): string {
  if (rows === null) return `## ${title}\n\n這項資料載入失敗，請說明缺少這項資料，不要推測。`
  if (rows.length === 0) return `## ${title}\n\n這檔股票目前沒有這項資料。可能是 ETF 沒有本益比、月營收和 EPS，或是資料累積的時間還不夠。`
  return `## ${title}\n\n${describe(rows)}`
}

const table = (headings: string[], rows: string[][]) =>
  [headings, headings.map(() => '---'), ...rows].map((cells) => `| ${cells.join(' | ')} |`).join('\n')

function pricePart(prices: DailyPrice[], { code }: Named): string {
  const isUs = isUsCode(code)
  const unit = unitOf(code)
  const formatLots = (shares: number) => formatVolume(shares, lotSizeOf(code))
  const latest = prices.at(-1)!
  const closes = prices.map((price) => price.close)
  const averages = [5, 20, 60].map((period) => {
    const value = movingAverage(closes, period).at(-1) ?? null
    const gap = value === null ? null : (latest.close / value - 1) * 100
    return `- ${period} 日均線：${formatPrice(value)} ${unit}，收盤價與均線相差 ${formatGrowth(gap)}`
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

  return `資料日期：${latest.date}${isUs ? '（美東時間）' : ''}。單位為${unit}，${isUs ? '股價已依股票分割調整，沒有還原配息' : isSplitAdjusted(prices) ? '股價和成交量已依股票分割調整，沒有還原除權息' : '股價未還原除權息'}。

- 收盤價：${formatPrice(latest.close)} ${unit}，${formatChange(latest.change, changePercent(latest))}
${averages.join('\n')}
- 漲跌幅：${performance.join('、')}
- ${year}最高 ${formatPrice(highest.high)} ${unit}（${highest.date}），最低 ${formatPrice(lowest.low)} ${unit}（${lowest.date}）
- 成交量：${formatLots(latest.volume)}，最近 ${recent.length} 個交易日平均 ${formatLots(averageVolume)}
${isUs ? '' : `- ${year}除權息或調整參考價的日期：${adjustments.join('、') || '無'}`}${
    adjustments.length > 0
      ? '。跨越這些日期的漲跌幅、均線和高低點，都包含股價調整的影響，不完全是市場漲跌'
      : ''
  }

最近 ${recent.length} 個交易日：

${table(
  ['日期', '開盤', '最高', '最低', '收盤', '漲跌幅', '成交量'],
  recent.map((price) => [
    price.date,
    price.isEmerging ? '—' : formatPrice(price.open),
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

function epsPart(rows: QuarterlyEps[], { code }: Named): string {
  const quarters = withEpsGrowth(rows).slice(-EPS_QUARTERS)
  // 有些季度算不出單季時，才需要另外列出累計
  const showCumulative = quarters.some(({ eps }) => eps === null)
  return `最新季度：${formatQuarter(quarters.at(-1)!.date)}。單位為${unitOf(code)}，${isUsCode(code) ? US_EPS_METHOD : EPS_METHOD}，去年同季不是正數時不計算年增率。${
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

const MARGIN_DAYS = 10
const DIVIDEND_ROWS = 12

function marginPart(days: MarginDay[]): string {
  const recent = days.slice(-MARGIN_DAYS)
  const [first, latest] = [days[0]!, days.at(-1)!]
  const ratio = shortRatio(latest)
  return `最新資料：${latest.date}。單位為張。

- 融資餘額：${formatAmount(latest.margin)} 張，從 ${first.date} 起增減 ${formatSignedAmount(latest.margin - first.margin)} 張
- 融券餘額：${formatAmount(latest.short)} 張，從 ${first.date} 起增減 ${formatSignedAmount(latest.short - first.short)} 張
- 券資比：${ratio === null ? '沒有融資餘額，無法計算' : formatPercent(ratio)}

最近 ${recent.length} 個交易日：

${table(
  ['日期', '融資餘額', '融資增減', '融券餘額', '融券增減'],
  recent.map((day) => [
    day.date,
    formatAmount(day.margin),
    formatSignedAmount(day.marginChange),
    formatAmount(day.short),
    formatSignedAmount(day.shortChange),
  ]),
)}`
}

function financialPart(rows: FinancialQuarter[], isUs: boolean): string {
  const quarters = rows.slice(-EPS_QUARTERS)
  const money = (value: number | null) => (value === null ? '—' : formatMoney(value))
  const ratio = (value: number | null) => (value === null ? '—' : formatPercent(value))
  return `最新季度：${formatQuarter(quarters.at(-1)!.date)}。${isUs ? '金額為財報幣別的單季數字，季度以結束的月份標示。' : '金額為新台幣單季數字，第四季由全年推算。'}ROE 是近四季歸屬母公司淨利除以平均權益。寫「—」代表沒有揭露或無法計算，例如金融業沒有毛利。

${table(
  ['季度', '營業收入', '毛利率', '營益率', '淨利率', '母公司淨利', 'ROE', '負債比率'],
  quarters.map((row) => [
    formatQuarter(row.date),
    money(row.revenue),
    ratio(row.grossMargin),
    ratio(row.operatingMargin),
    ratio(row.netMargin),
    money(row.parentIncome ?? row.netIncome),
    ratio(row.roe),
    ratio(row.debtRatio),
  ]),
)}`
}

function dividendPart(rows: DividendRecord[], prices: DailyPrice[], { code }: Named): string {
  const unit = unitOf(code)
  const latest = prices.at(-1)
  const current = trailingYield(prices, rows)
  const recent = latest ? dividendsBetween(rows, monthsBefore(latest.date, 12), latest.date) : []
  return `單位為${unit}。${
    isUsCode(code) ? '日期和金額由還原價推算，是近似值。' : '除權和「權息」的金額包含配股換算的價值。'
  }

- 近 1 年除權息 ${recent.length} 次，現金股利換算殖利率 ${current === null ? '—' : formatPercent(current)}

${table(
  ['除權息日', '種類', '每股金額', '占前一天收盤價'],
  rows
    .slice(-DIVIDEND_ROWS)
    .map((row) => [row.date, `除${row.kind}`, formatPrice(row.value), formatPercent((row.value / row.before) * 100)]),
)}`
}

/** ETF 比較頁的數據 */
export interface EtfPromptData {
  /** 正在比較的幾檔排在前面 */
  rows: EtfRow[]
  selected: string[]
  period: { id: PeriodId; label: string }
  date: string
}

export const buildEtfFollowUp = (question: string) => followUp('前面列出的 ETF', question)

export function buildEtfPrompt(
  { rows, selected, period, date }: EtfPromptData,
  today: string,
  question: string,
): string {
  const chosen = rows.filter(({ code }) => selected.includes(code))
  const others = rows.filter(({ code }) => !selected.includes(code))
  const toCells = (row: EtfRow) => {
    const gain = dividendGain(row, period.id)
    return [
      `${row.name}（${row.code}）`,
      formatGrowth(row.price[period.id]),
      formatGrowth(row.total[period.id]),
      gain === null ? '—' : formatPrice(Math.max(gain, 0)),
      formatGrowth(row.total['1m']),
      formatGrowth(row.total['1y']),
      row.dividendYield === null ? '—' : formatPercent(row.dividendYield),
      `${formatGrowth(row.drawdown)}${row.isYoung ? '（上市不到 1 年）' : ''}`,
    ]
  }
  const headings = [
    'ETF',
    `近 ${period.label}股價漲跌`,
    `近 ${period.label}含息報酬`,
    '配息貢獻（百分點）',
    '近 1 個月含息',
    '近 1 年含息',
    '殖利率',
    '近 1 年最大回落',
  ]
  return finish([
    `請根據下面的數據，用繁體中文回答關於這些 ETF 的問題。

問題：${question}

${RULES}

數據整理日期：${today}，股價到 ${date}
資料來源：FinMind。報酬以各自的幣別計算，沒有換算匯率。含息報酬假設在除息日用配息買回同一檔，不扣稅費。`,
    `## 正在比較的 ETF\n\n${table(headings, chosen.map(toCells))}`,
    ...(others.length > 0
      ? [`## 其他 ETF，供對照\n\n${table(headings, others.map(toCells))}`]
      : []),
  ])
}

/** 投資組合的數據。只包含總計和目前持股，不包含每一筆交易 */
export interface PortfolioPromptData {
  name: string
  date: string
  rate?: number
  total: Totals
  holdings: Holding[]
  nameOf: (code: string) => string
}

export const buildPortfolioFollowUp = (question: string) => followUp('前面列出的投資組合', question)

export function buildPortfolioPrompt(
  { name, date, rate, total, holdings, nameOf }: PortfolioPromptData,
  today: string,
  question: string,
): string {
  const growth = (part: number, whole: number) => formatGrowth(whole > 0 ? (part / whole) * 100 : null)
  return finish([
    `請根據下面的數據，用繁體中文回答關於投資組合「${name}」的問題。

問題：${question}

${RULES}
- 不要建議加碼、減碼或調整比例，只說明目前的狀況。

數據整理日期：${today}，股價到 ${date}
股價來源：FinMind、臺灣證券交易所和證券櫃檯買賣中心。交易由使用者自己記錄。${
      rate === undefined ? '' : `1 美元 = ${formatPrice(rate)} 新台幣。`
    }`,
    `## 總計（新台幣）

- 市值：${formatAmount(total.value)}
- 投入成本：${formatAmount(total.cost)}
- 未實現損益：${formatSignedAmount(total.unrealized)}（${growth(total.unrealized, total.cost)}）
- 已實現損益：${formatSignedAmount(total.realized)}
- 已領股利：${formatAmount(total.dividends)}
- 年化報酬率（XIRR，包含股利和已實現損益）：${formatGrowth(total.xirr)}
- 損益中因匯率變動產生的部分：${formatSignedAmount(total.fx)}`,
    `## 目前持股

${table(
  ['持股', '占比', '市值（台幣）', '未實現損益（台幣）', '報酬率', '其中匯率影響（台幣）', '已領股利（台幣）'],
  holdings.map((item) => [
    `${nameOf(item.code)}（${item.code}）`,
    formatPercent(total.value > 0 ? (item.valueTwd / total.value) * 100 : 0),
    formatAmount(item.valueTwd),
    formatSignedAmount(item.unrealizedTwd),
    growth(item.unrealizedTwd, item.costTwd),
    formatSignedAmount(item.unrealizedFx),
    formatAmount(item.dividendsTwd),
  ]),
)}`,
  ])
}
