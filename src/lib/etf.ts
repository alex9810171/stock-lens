// ETF 表現的計算：比較用的走勢、對齊日期的 K 線、表格數字和重點文字
import type { ChartBar } from '../components/PriceChart.tsx'
import { monthsBefore } from './dates.ts'
import { dividendsBetween, type DividendRecord } from './dividends.ts'
import { formatGrowth } from './format.ts'
import {
  comparablePart,
  inCurrentShares,
  maxDrawdown,
  PERIODS,
  periodStart,
  returnSince,
  splitCloseOf,
  totalCloseOf,
  trailingYield,
  type PeriodId,
} from './performance.ts'
import { movingAverage, type DailyPrice } from './prices.ts'

export interface EtfSeries {
  code: string
  name: string
  prices: DailyPrice[]
  dividends: DividendRecord[]
}

export interface EtfRow {
  code: string
  name: string
  /** 只看股價和含配息的各期間報酬（%）。上市時間不夠長時是 null */
  price: Record<PeriodId, number | null>
  total: Record<PeriodId, number | null>
  dividendYield: number | null
  drawdown: number
  /** 資料不到一年 */
  isYoung: boolean
}

export function summarizeEtf({ code, name, prices, dividends }: EtfSeries): EtfRow | null {
  const latest = prices.at(-1)
  if (!latest) return null
  const returns = (withDividends: boolean) =>
    Object.fromEntries(
      PERIODS.map(({ id }) => [id, returnSince(prices, periodStart(latest.date, id), withDividends)]),
    ) as EtfRow['price']
  const yearStart = periodStart(latest.date, '1y')
  return {
    code,
    name,
    price: returns(false),
    total: returns(true),
    dividendYield: trailingYield(prices, dividends),
    drawdown: maxDrawdown(prices, yearStart),
    isYoung: prices[0]!.date > yearStart,
  }
}

/** 配息貢獻：含息報酬比股價漲跌多出幾個百分點 */
export const dividendGain = ({ price, total }: EtfRow, period: PeriodId): number | null =>
  price[period] === null || total[period] === null ? null : total[period] - price[period]

export interface Comparison {
  dates: string[]
  /** 從第一天起的漲跌（%） */
  lines: { code: string; price: number[]; total: number[] }[]
  /** 有一檔比較晚上市，所以全部改從那天開始比較 */
  shortenedBy?: { name: string; date: string }
}

/** 幾檔從同一天開始比較。其中一個市場休市時，沿用前一個交易日的收盤價 */
export function compareEtfs(series: EtfSeries[], startDate: string): Comparison {
  const available = series
    .filter(({ prices }) => prices.length > 0)
    .map((item) => ({ ...item, prices: comparablePart(item.prices) }))
  if (available.length === 0) return { dates: [], lines: [] }
  const youngest = available.reduce((a, b) => (b.prices[0]!.date > a.prices[0]!.date ? b : a))
  const first = youngest.prices[0]!.date
  const start = first > startDate ? first : startDate

  // 起點是當天或之前最近的收盤價，和表格的報酬使用相同的算法
  const bases = available.map(({ prices }) => prices.findLast(({ date }) => date <= start)!)
  const dates = [
    ...new Set([start, ...available.flatMap(({ prices }) => prices.map(({ date }) => date))]),
  ]
    .filter((date) => date >= start)
    .sort()
  const lines = available.map(({ code, prices }, order) => {
    const base = bases[order]!
    let index = prices.indexOf(base)
    const points = dates.map((date) => {
      while (index + 1 < prices.length && prices[index + 1]!.date <= date) index += 1
      return prices[index]!
    })
    return {
      code,
      price: points.map((point) => (splitCloseOf(point) / splitCloseOf(base) - 1) * 100),
      total: points.map((point) => (totalCloseOf(point) / totalCloseOf(base) - 1) * 100),
    }
  })
  return { dates, lines, ...(first > startDate && { shortenedBy: { name: youngest.name, date: first } }) }
}

export interface AlignedChart {
  bars: ChartBar[]
  /** 均線，順序和 periods 相同 */
  averages: (number | null)[][]
}

/** 上下排列的 K 線：所有圖表使用相同的日期，休市日留空。均線只用交易日計算 */
export function alignCharts(series: EtfSeries[], startDate: string, periods: number[]) {
  const dates = [...new Set(series.flatMap(({ prices }) => prices.map(({ date }) => date)))]
    .filter((date) => date >= startDate)
    .sort()
  const charts = series.map(({ prices }): AlignedChart => {
    // K 線圖使用還原分割的價格，才不會在分割當天斷開
    const rows = prices.map((price) => {
      const ratio = splitCloseOf(price) / price.close
      const { date, open, high, low, close, volume } = price
      return {
        date,
        from: date,
        open: open * ratio,
        high: high * ratio,
        low: low * ratio,
        close: close * ratio,
        volume: volume / ratio,
      }
    })
    const closes = rows.map(({ close }) => close)
    const lines = periods.map((period) => movingAverage(closes, period))
    const indexes = new Map(rows.map(({ date }, index) => [date, index]))
    return {
      bars: dates.map((date) => rows[indexes.get(date) ?? -1] ?? { date }),
      averages: lines.map((line) => dates.map((date) => line[indexes.get(date) ?? -1] ?? null)),
    }
  })
  return { dates, charts }
}

/** 這段期間（不含起始日）的現金配息次數和合計 */
export function paidDividends({ prices, dividends }: EtfSeries, startDate: string) {
  const latest = prices.at(-1)?.date ?? startDate
  const paid = inCurrentShares(dividendsBetween(dividends, startDate, latest), prices).filter(
    ({ kind }) => kind !== '權',
  )
  return { count: paid.length, amount: paid.reduce((sum, { value }) => sum + value, 0) }
}

export const startOf = (series: EtfSeries[], months: number): string => {
  const latest = series.reduce((date, { prices }) => {
    const own = prices.at(-1)?.date ?? ''
    return own > date ? own : date
  }, '')
  return latest && monthsBefore(latest, months)
}

/**
 * 依數字產生的重點。只描述事實，不評論好壞。
 * 基準是元大台灣50，沒有載入時省略那一句。
 */
export function describeEtfs(rows: EtfRow[], period: PeriodId, withDividends: boolean): string[] {
  const valueOf = (row: EtfRow) => (withDividends ? row.total : row.price)[period]
  const known = rows.filter((row) => valueOf(row) !== null)
  if (known.length < 2) return []
  const sorted = known.toSorted((a, b) => valueOf(b)! - valueOf(a)!)
  const [best, worst] = [sorted[0]!, sorted.at(-1)!]
  const text = (row: EtfRow) => `${row.name}（${formatGrowth(valueOf(row))}）`
  const lines = [`漲幅最大的是${text(best)}，最小的是${text(worst)}。`]

  const base = known.find(({ code }) => code === '0050')
  if (base) {
    const others = known.filter((row) => row !== base)
    const higher = others.filter((row) => valueOf(row)! > valueOf(base)!).length
    lines.push(`其他 ${others.length} 檔中，有 ${higher} 檔的報酬高於${text(base)}。`)
  }

  const full = rows.filter(({ isYoung }) => !isYoung).toSorted((a, b) => b.drawdown - a.drawdown)
  if (full.length >= 2) {
    const drop = (row: EtfRow) => `${row.name}（${formatGrowth(row.drawdown)}）`
    lines.push(`近 1 年從高點回落最少的是${drop(full[0]!)}，最多的是${drop(full.at(-1)!)}。`)
  }

  const gains = known
    .map((row) => ({ row, gain: dividendGain(row, period) ?? 0 }))
    .sort((a, b) => b.gain - a.gain)
  if (withDividends && gains[0]!.gain >= 0.01) {
    const { row } = gains[0]!
    lines.push(
      `配息影響最大的是${row.name}：股價 ${formatGrowth(row.price[period])}，含息 ${formatGrowth(row.total[period])}。`,
    )
  }
  return lines
}

export const ETF_PERIODS: { id: PeriodId; label: string; months: number }[] = [
  { id: '1m', label: '1 個月', months: 1 },
  { id: '3m', label: '3 個月', months: 3 },
  { id: '6m', label: '6 個月', months: 6 },
  { id: '1y', label: '1 年', months: 12 },
]
