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

/** 來源提供的每股盈餘（元）。FinMind 是單季，證交所是累計，合併後可能兩者都有。 */
export interface EpsRecord {
  /** 該季最後一天，例如 2026-09-30 */
  date: string
  /** 單季 */
  eps?: number
  /** 從年初累計到該季 */
  cumulative?: number
}

export interface QuarterlyEps {
  date: string
  /** 單季每股盈餘（元）。只有累計，而且缺少前面的季度時算不出來，是 null。 */
  eps: number | null
  /** 證交所公告的累計數字，從年初到該季 */
  cumulative?: number
}

/** 年增率（%）。去年同期不是正數時，算出來的百分比沒有意義，回傳 null。 */
export function growthRate(
  current: number | null,
  previous: number | null | undefined,
): number | null {
  if (current === null || previous == null || previous <= 0) return null
  return ((current - previous) / previous) * 100
}

/** 去年同期的日期或月份，例如 2026-11 → 2025-11 */
export const lastYear = (period: string) => `${Number(period.slice(0, 4)) - 1}${period.slice(4)}`

/** 季度的連續編號，相鄰兩季相差 1 */
export const quarterIndex = (date: string) =>
  Number(date.slice(0, 4)) * 4 + Math.ceil(Number(date.slice(5, 7)) / 3)

/** 補上單季 EPS：來源沒有提供時，用累計減去前幾季。資料要依日期排序。 */
export function toQuarterlyEps(records: EpsRecord[]): QuarterlyEps[] {
  // 從年初到各季的合計，沒有公告的累計時由單季加總
  const totals = new Map<number, number>()
  return records.map(({ date, eps, cumulative }) => {
    const index = quarterIndex(date)
    const before = date.slice(5, 7) === '03' ? 0 : totals.get(index - 1)
    const single =
      eps ??
      (cumulative === undefined || before === undefined
        ? null
        : // 避免 0.63 - 0.21 這類小數誤差
          Math.round((cumulative - before) * 100) / 100)
    const total =
      cumulative ?? (before === undefined || single === null ? undefined : before + single)
    if (total !== undefined) totals.set(index, total)
    return { date, eps: single, ...(cumulative !== undefined && { cumulative }) }
  })
}

/** 截至某一季的近四季 EPS 合計。四季不完整或不連續時是 null。 */
export function trailingEps(quarters: QuarterlyEps[], index: number): number | null {
  const latest = quarters[index]
  // 第四季的累計就是全年
  if (latest?.cumulative !== undefined && latest.date.slice(5, 7) === '12') return latest.cumulative
  const recent = quarters.slice(Math.max(0, index - 3), index + 1)
  if (recent.length < 4) return null
  if (quarterIndex(recent[3]!.date) - quarterIndex(recent[0]!.date) !== 3) return null
  return recent.reduce<number | null>(
    (sum, { eps }) => (sum === null || eps === null ? null : sum + eps),
    0,
  )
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
