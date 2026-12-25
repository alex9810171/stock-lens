// 這台電腦設定了哪些 API key。只有本機版會查詢，公開版一律當成沒有設定。
import { useSyncExternalStore } from 'react'
import { IS_LOCAL } from './source.ts'

export interface Services {
  /** 「問 AI」可以直接回答 */
  gemini: boolean
  /** 美股財報、EPS、除息日和 ETF 資料 */
  usData: boolean
}

let current: Services = { gemini: false, usData: false }
const listeners = new Set<() => void>()

export const services = {
  get: () => current,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
}

/** 打開網站時查一次。貼上 key 後重新整理網頁就會生效 */
export async function loadServices(): Promise<void> {
  if (!IS_LOCAL) return
  const response = await fetch('/api/services').catch(() => null)
  if (!response?.ok || !response.headers.get('Content-Type')?.includes('json')) return
  const { gemini, usData } = (await response.json()) as Partial<Services>
  current = { gemini: gemini === true, usData: usData === true }
  listeners.forEach((listener) => listener())
}

export const useServices = () => useSyncExternalStore(services.subscribe, services.get)
