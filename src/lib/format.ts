const decimal = new Intl.NumberFormat('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })
const compact = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 })

const signOf = (value: number) => (value > 0 ? '+' : value < 0 ? '−' : '')

/** 固定兩位小數，用在股價、EPS 和倍數 */
export const formatPrice = (value: number | null | undefined) =>
  value == null ? '—' : decimal.format(value).replace('-', '−')

export const formatPercent = (value: number) => `${formatPrice(value)}%`

/** 加上正負號的百分比，用在年增率 */
export const formatGrowth = (value: number | null) =>
  value === null ? '—' : `${signOf(value)}${decimal.format(Math.abs(value))}%`

/** 成交股數轉成張數 */
export const formatLots = (shares: number) => {
  const lots = shares / 1000
  return lots > 0 && lots < 1 ? '不到 1 張' : `${integer.format(lots)} 張`
}

/** 買賣超股數轉成張數，加上正負號，不含單位 */
export const formatNetLots = (shares: number) => {
  const lots = Math.round(shares / 1000)
  return `${signOf(lots)}${integer.format(Math.abs(lots))}`
}

export const formatAxisLots = (lots: number) => {
  const size = Math.abs(lots)
  const text = size >= 10_000 ? `${Number((size / 10_000).toFixed(1))}萬` : integer.format(size)
  return `${lots < 0 ? '−' : ''}${text}`
}

/** 金額，依大小使用億或萬 */
export const formatMoney = (value: number) => {
  const size = Math.abs(value)
  const text = size >= 1e8 ? `${compact.format(size / 1e8)} 億` : `${integer.format(size / 1e4)} 萬`
  return size === 0 ? '0' : `${value < 0 ? '−' : ''}${text}`
}

export const formatAxisNumber = (value: number) => compact.format(value).replace('-', '−')

/** 2026-11 → 2026 年 11 月 */
export const formatMonth = (month: string) =>
  `${month.slice(0, 4)} 年 ${Number(month.slice(5, 7))} 月`

/** 2026-09-30 → 2026 Q3 */
export const formatQuarter = (date: string) =>
  `${date.slice(0, 4)} Q${Math.ceil(Number(date.slice(5, 7)) / 3)}`

/** 從年初累計到該季，2026-09-30 → 2026 前三季 */
export const formatYearToDate = (date: string) =>
  `${date.slice(0, 4)} ${['第一季', '上半年', '前三季', '全年'][Math.ceil(Number(date.slice(5, 7)) / 3) - 1]}`

/** 漲跌同時用箭頭和正負號表示，不只靠顏色 */
export function formatChange(change: number | null, percent: number | null): string {
  if (change === null || percent === null) return '除權息或無參考價，不計漲跌'
  if (change === 0) return '平盤 0.00（0.00%）'
  const [arrow, sign] = change > 0 ? ['▲', '+'] : ['▼', '−']
  return `${arrow} ${sign}${decimal.format(Math.abs(change))}（${sign}${decimal.format(Math.abs(percent))}%）`
}

export const directionOf = (change: number | null): 'up' | 'down' | 'flat' =>
  change === null || change === 0 ? 'flat' : change > 0 ? 'up' : 'down'
