import type { BarSize } from './bars.ts'
import { asRecord } from './json.ts'
import { createStore } from './storage.ts'

export type IndicatorId = 'kd' | 'macd' | 'rsi'
export type UpDown = 'red-up' | 'green-up'
export type ThemeChoice = 'system' | 'light' | 'dark'

export interface Settings {
  /** 右側「問 AI」欄是否展開。窄螢幕一律從收合開始 */
  assistant: boolean
  /** 走勢圖顯示最近幾個月 */
  months: number
  barSize: BarSize
  /** 在除息日標線，比較 ETF 時也把配息算進報酬 */
  dividends: boolean
  /** 走勢圖使用還原價 */
  adjusted: boolean
  bollinger: boolean
  indicators: IndicatorId[]
  /** 台股慣例是紅漲綠跌，美股相反 */
  upDown: UpDown
  /** 個股頁「比較」分頁的其他股票和期間 */
  compareWith: string[]
  compareMonths: number
  /** 定期定額試算的標的：代號，或 portfolio:編號 */
  planTarget: string
  planMonthly: number
  /** 開始日期。空字串代表 5 年前 */
  planStart: string
  /** 自選股的排列方式 */
  watchSort: 'custom' | 'change' | 'code'
  theme: ThemeChoice
  /** 正在看的投資組合 */
  portfolio: string | null
  /** 投資組合走勢圖的期間、內容和比較對象 */
  portfolioMonths: number
  portfolioChart: 'growth' | 'value'
  benchmark: '0050' | 'VOO'
  /** 投資組合的金額：全部換成台幣，或各自幣別 */
  portfolioCurrency: 'twd' | 'native'
}

const MONTH_CHOICES = [1, 3, 6, 12, 36, 120, 480]
const INDICATORS: IndicatorId[] = ['kd', 'macd', 'rsi']

/** 存的內容不在選項裡時使用預設值 */
const oneOf = <T>(choices: readonly T[], value: unknown, fallback: T): T =>
  choices.includes(value as T) ? (value as T) : fallback

export function parseSettings(value: unknown): Settings {
  const saved = asRecord(value)
  return {
    assistant: saved.assistant !== false,
    months: oneOf(MONTH_CHOICES, saved.months, 6),
    barSize: oneOf(['day', 'week', 'month'], saved.barSize, 'day'),
    dividends: saved.dividends !== false,
    adjusted: saved.adjusted === true,
    bollinger: saved.bollinger === true,
    indicators: INDICATORS.filter(
      (id) => Array.isArray(saved.indicators) && saved.indicators.includes(id),
    ),
    upDown: oneOf(['red-up', 'green-up'], saved.upDown, 'red-up'),
    compareWith: Array.isArray(saved.compareWith)
      ? saved.compareWith.filter((code) => typeof code === 'string').slice(0, 4)
      : ['0050'],
    compareMonths: oneOf(MONTH_CHOICES, saved.compareMonths, 6),
    planTarget: typeof saved.planTarget === 'string' && saved.planTarget ? saved.planTarget : '0050',
    planMonthly:
      typeof saved.planMonthly === 'number' && saved.planMonthly >= 0 ? saved.planMonthly : 10_000,
    planStart:
      typeof saved.planStart === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(saved.planStart)
        ? saved.planStart
        : '',
    watchSort: oneOf(['custom', 'change', 'code'], saved.watchSort, 'custom'),
    theme: oneOf(['system', 'light', 'dark'], saved.theme, 'system'),
    portfolio: typeof saved.portfolio === 'string' ? saved.portfolio : null,
    portfolioMonths: oneOf([...MONTH_CHOICES, 0], saved.portfolioMonths, 6),
    portfolioChart: oneOf(['growth', 'value'], saved.portfolioChart, 'growth'),
    benchmark: oneOf(['0050', 'VOO'], saved.benchmark, '0050'),
    portfolioCurrency: oneOf(['twd', 'native'], saved.portfolioCurrency, 'twd'),
  }
}

export const settings = createStore('stock-lens:settings', parseSettings)

export const updateSettings = (changes: Partial<Settings>) =>
  settings.set((current) => ({ ...current, ...changes }))
