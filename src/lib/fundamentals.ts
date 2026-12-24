export interface Valuation {
  date: string
  /** 本益比。虧損時沒有本益比，是 null。 */
  per: number | null
  /** 股價淨值比 */
  pbr: number | null
  /** 殖利率（%） */
  dividendYield: number
}

export interface MonthlyRevenue {
  /** 營收所屬月份，格式 YYYY-MM */
  month: string
  /** 新台幣元。金融業可能是負數。 */
  revenue: number
  /** 證交所公告附帶的去年同月營收。公司重編過時，會和去年公布的數字不同，計算年增率要優先使用。 */
  previous?: number
}

export interface QuarterlyEps {
  /** 該季最後一天，例如 2026-09-30 */
  date: string
  /** 單季每股盈餘（元） */
  eps: number
}

/** 年增率（%）。去年同期不是正數時，算出來的百分比沒有意義，回傳 null。 */
export function growthRate(current: number, previous: number | undefined): number | null {
  return previous !== undefined && previous > 0 ? ((current - previous) / previous) * 100 : null
}

/** 去年同期的日期或月份，例如 2026-11 → 2025-11 */
export const lastYear = (period: string) => `${Number(period.slice(0, 4)) - 1}${period.slice(4)}`

/** 季度的連續編號，相鄰兩季相差 1 */
export const quarterIndex = (date: string) =>
  Number(date.slice(0, 4)) * 4 + Math.ceil(Number(date.slice(5, 7)) / 3)

/** 截至某一季的近四季 EPS 合計。四季不完整或不連續時是 null。 */
export function trailingEps(quarters: QuarterlyEps[], index: number): number | null {
  const recent = quarters.slice(Math.max(0, index - 3), index + 1)
  if (recent.length < 4) return null
  if (quarterIndex(recent[3]!.date) - quarterIndex(recent[0]!.date) !== 3) return null
  return recent.reduce((sum, quarter) => sum + quarter.eps, 0)
}

/** 最低、中位數、最高。null 不列入計算，全部都是 null 時回傳 null。 */
export function summarize(values: (number | null)[]) {
  const sorted = values.filter((value) => value !== null).sort((a, b) => a - b)
  if (sorted.length === 0) return null
  const middle = sorted.length / 2
  const median = (sorted[Math.ceil(middle) - 1]! + sorted[Math.floor(middle)]!) / 2
  return { min: sorted[0]!, median, max: sorted.at(-1)! }
}

/** 加上去年同月營收和年增率 */
export function withRevenueGrowth(rows: MonthlyRevenue[]) {
  const revenueByMonth = new Map(rows.map((row) => [row.month, row.revenue]))
  return rows.map((row) => {
    const previous = row.previous ?? revenueByMonth.get(lastYear(row.month))
    return { ...row, previous, growth: growthRate(row.revenue, previous) }
  })
}

/** 加上年增率和近四季合計 */
export function withEpsGrowth(rows: QuarterlyEps[]) {
  const epsByDate = new Map(rows.map((row) => [row.date, row.eps]))
  return rows.map((row, index) => ({
    ...row,
    growth: growthRate(row.eps, epsByDate.get(lastYear(row.date))),
    trailing: trailingEps(rows, index),
  }))
}
