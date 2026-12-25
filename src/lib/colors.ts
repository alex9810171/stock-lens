// 圖表顏色都定義在 styles.css 的變數，切換漲跌顏色或深色模式時才會一起改變。

/** 台股慣例：紅色代表上漲或買超，綠色代表下跌或賣超。可以在設定裡對調 */
export const UP = 'var(--chart-up)'
export const DOWN = 'var(--chart-down)'
export const SERIES = 'var(--series-1)'

/** 比較圖每一檔的顏色，依加入的順序固定，移除其中一檔時其他的不變色 */
export const SLOT_COLORS = [
  'var(--series-1)',
  'var(--series-2)',
  'var(--series-3)',
  'var(--series-4)',
  'var(--series-5)',
]

/** 均線的顏色 */
export const AVERAGES = [
  { period: 5, color: 'var(--average-1)' },
  { period: 20, color: 'var(--average-2)' },
  { period: 60, color: 'var(--average-3)' },
]

/** 畫在 canvas 上的圖表不能直接使用 CSS 變數，要先換成實際的顏色 */
export function resolveColor(color: string, element: Element): string {
  const name = /^var\((--[\w-]+)\)$/.exec(color)?.[1]
  return name ? getComputedStyle(element).getPropertyValue(name).trim() : color
}
