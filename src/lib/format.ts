const decimal = new Intl.NumberFormat('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })
const compact = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 })

const fractional = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 4 })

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

/** 成交量：台股用張，美股用股。美股的數字很大，用萬或億表示 */
export const formatVolume = (shares: number, lotSize: number) => {
  if (lotSize === 1000) return formatLots(shares)
  if (shares >= 1e8) return `${compact.format(shares / 1e8)} 億股`
  return shares >= 1e4 ? `${integer.format(shares / 1e4)} 萬股` : `${integer.format(shares)} 股`
}

/** 整數金額，用在台幣合計 */
export const formatAmount = (value: number) => integer.format(Math.round(value)).replace('-', '−')

/** 加上正負號的整數金額 */
export const formatSignedAmount = (value: number) => {
  const rounded = Math.round(value)
  return `${signOf(rounded)}${integer.format(Math.abs(rounded))}`
}

/** 加上正負號、固定兩位小數，用在美元損益 */
export const formatSigned = (value: number) => `${signOf(value)}${decimal.format(Math.abs(value))}`

/** 指數和匯率的漲跌，例如「+768.89（+2.06%）」 */
export const formatMove = (change: number | null, percent: number | null, digits = 2) =>
  change === null || percent === null
    ? '—'
    : `${signOf(change)}${formatDigits(Math.abs(change), digits)}（${formatGrowth(percent)}）`

/** 指數兩位小數，匯率三位 */
export const formatDigits = (value: number, digits: number) =>
  digits === 2 ? formatPrice(value) : value.toFixed(digits)

/** 股數，零股最多顯示 4 位小數 */
export const formatShares = (shares: number) => fractional.format(shares)

/** 座標軸上的數量，單位另外說明 */
export const formatAxisCount = (count: number) => {
  const size = Math.abs(count)
  const text =
    size >= 1e8
      ? `${Number((size / 1e8).toFixed(1))}億`
      : size >= 10_000
        ? `${Number((size / 10_000).toFixed(1))}萬`
        : integer.format(size)
  return `${count < 0 ? '−' : ''}${text}`
}

/** 金額，依大小使用億或萬 */
export const formatMoney = (value: number) => {
  const size = Math.abs(value)
  const text =
    size >= 1e8
      ? `${compact.format(size / 1e8)} 億`
      : size >= 1e4
        ? `${integer.format(size / 1e4)} 萬`
        : integer.format(size)
  return size === 0 ? '0' : `${value < 0 ? '−' : ''}${text}`
}

/** 座標軸上的金額。相鄰刻度的差距可能不到 1 萬，所以保留小數 */
export const formatAxisMoney = (value: number) => {
  const size = Math.abs(value)
  const text =
    size >= 1e8
      ? `${compact.format(size / 1e8)} 億`
      : size >= 1e4
        ? `${compact.format(size / 1e4)} 萬`
        : integer.format(size)
  return `${value < 0 ? '−' : ''}${text}`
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
