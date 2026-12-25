import { useSyncExternalStore } from 'react'
import { settings, type ThemeChoice } from './settings.ts'
import { useStore } from './storage.ts'

export type Theme = 'light' | 'dark'

const DARK = '(prefers-color-scheme: dark)'

/** 跟隨系統時，看系統目前是不是深色 */
export const resolveTheme = (choice: ThemeChoice, systemIsDark: boolean): Theme =>
  choice === 'system' ? (systemIsDark ? 'dark' : 'light') : choice

const subscribe = (listener: () => void) => {
  const query = matchMedia(DARK)
  query.addEventListener('change', listener)
  return () => query.removeEventListener('change', listener)
}

/** 目前使用的主題。系統設定改變時會跟著改 */
export function useTheme(): Theme {
  const { theme } = useStore(settings)
  const systemIsDark = useSyncExternalStore(subscribe, () => matchMedia(DARK).matches)
  return resolveTheme(theme, systemIsDark)
}

/** 畫在 canvas 上的圖表不會跟著 CSS 改變，這個值改變時要重畫 */
export function useChartTheme(): string {
  const { upDown } = useStore(settings)
  return `${useTheme()}/${upDown}`
}
