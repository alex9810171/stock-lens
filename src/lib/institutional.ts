import { daysBefore, monthsBefore } from './dates.ts'
import { HISTORY_MONTHS } from './history.ts'

/** 三大法人單日買賣超，單位是股。正數是買超，負數是賣超。 */
export interface InstitutionalDay {
  date: string
  foreign: number
  trust: number
  dealer: number
  total: number
}

export type Investor = Exclude<keyof InstitutionalDay, 'date'>

export const INVESTORS: { key: Investor; label: string }[] = [
  { key: 'total', label: '合計' },
  { key: 'foreign', label: '外資' },
  { key: 'trust', label: '投信' },
  { key: 'dealer', label: '自營商' },
]

/** 統計買賣超的期間。用日曆天計算，因為冷門股不是每天都有資料。 */
export const recentPeriods = (today: string) => [
  { label: '近 1 週', start: daysBefore(today, 6) },
  { label: '近 1 個月', start: monthsBefore(today, 1) },
  {
    label: `近 ${HISTORY_MONTHS.institutional} 個月`,
    start: monthsBefore(today, HISTORY_MONTHS.institutional),
  },
]

/** 從某一天起（包含當天）的買賣超合計 */
export const netSince = (days: InstitutionalDay[], investor: Investor, startDate: string) =>
  days.reduce((sum, day) => (day.date >= startDate ? sum + day[investor] : sum), 0)
