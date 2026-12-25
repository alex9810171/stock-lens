import { useSyncExternalStore } from 'react'

export interface Toast {
  id: number
  text: string
  /** 可以復原的操作，附上復原的方法 */
  undo?: () => void
}

const SHOW_FOR = 6000
let toast: Toast | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let count = 0
const listeners = new Set<() => void>()

function set(next: Toast | null) {
  toast = next
  listeners.forEach((listener) => listener())
}

/** 在畫面下方顯示一段文字，幾秒後消失 */
export function showToast(text: string, undo?: () => void) {
  clearTimeout(timer)
  set({ id: (count += 1), text, undo })
  timer = setTimeout(() => set(null), SHOW_FOR)
}

export const hideToast = () => set(null)

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const useToast = () => useSyncExternalStore(subscribe, () => toast)
