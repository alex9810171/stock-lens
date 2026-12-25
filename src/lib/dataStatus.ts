// 本機資料服務目前的狀況。查詢次數用完時，畫面上方只說明一次，不必每個圖表各說一次。
import { useSyncExternalStore } from 'react'

/** 已經在畫面上方說明過原因的錯誤，圖表有其他資料可以顯示時不必再說一次 */
export class ReportedError extends Error {}

let problem: string | null = null
const listeners = new Set<() => void>()

/** null 代表恢復正常 */
export function reportProblem(message: string | null) {
  if (message === problem) return
  problem = message
  listeners.forEach((listener) => listener())
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useDataProblem = () => useSyncExternalStore(subscribe, () => problem)
