/** 台灣今天的日期，格式 YYYY-MM-DD */
export function todayInTaipei(now = new Date()): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(now)
}

/** 往前推幾天 */
export function daysBefore(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() - days)
  return date.toISOString().slice(0, 10)
}

/**
 * 說明一段資料涵蓋多久，例如「近 1 年」。
 * 資料開始得比較晚時，改為寫出開始日期，例如「2026-12-23 起」，避免誤以為涵蓋整段期間。
 */
export function periodLabel(firstDate: string, latestDate: string, months: number): string {
  // 期間的第一天可能遇到春節等連假，所以容許晚兩週
  const isCovered = daysBefore(firstDate, 14) <= monthsBefore(latestDate, months)
  if (!isCovered) return `${firstDate} 起`
  return months % 12 === 0 ? `近 ${months / 12} 年` : `近 ${months} 個月`
}

/** 往前推幾個月。目標月份沒有那一天時，取該月最後一天。 */
export function monthsBefore(isoDate: string, months: number): string {
  const [year, month, day] = isoDate.split('-').map(Number) as [number, number, number]
  const lastDay = new Date(Date.UTC(year, month - months, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 - months, Math.min(day, lastDay)))
    .toISOString()
    .slice(0, 10)
}
