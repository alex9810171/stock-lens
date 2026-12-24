const price = new Intl.NumberFormat('zh-TW', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const integer = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 0 })

export const formatPrice = (value: number | null | undefined) =>
  value == null ? '—' : price.format(value)

/** 成交股數轉成張數 */
export const formatLots = (shares: number) => {
  const lots = shares / 1000
  return lots > 0 && lots < 1 ? '不到 1 張' : `${integer.format(lots)} 張`
}

export const formatAxisLots = (lots: number) =>
  lots >= 10_000 ? `${Number((lots / 10_000).toFixed(1))}萬` : integer.format(lots)

/** 漲跌同時用箭頭和正負號表示，不只靠顏色 */
export function formatChange(change: number | null, percent: number | null): string {
  if (change === null || percent === null) return '除權息或無參考價，不計漲跌'
  if (change === 0) return '平盤 0.00（0.00%）'
  const [arrow, sign] = change > 0 ? ['▲', '+'] : ['▼', '−']
  return `${arrow} ${sign}${price.format(Math.abs(change))}（${sign}${price.format(Math.abs(percent))}%）`
}

export const directionOf = (change: number | null) =>
  change === null || change === 0 ? 'flat' : change > 0 ? 'up' : 'down'
