import { useSyncExternalStore } from 'react'

export interface Store<T> {
  get: () => T
  set: (value: T | ((current: T) => T)) => void
  subscribe: (listener: () => void) => () => void
}

/**
 * 存在瀏覽器的設定，重新整理後仍然保留，開著多個分頁時會同步。
 * parse 要檢查內容並補上缺少的欄位，讀到不認得的內容時回傳預設值。
 */
export function createStore<T>(key: string, parse: (saved: unknown) => T): Store<T> {
  const listeners = new Set<() => void>()
  let value: T | undefined

  function read(text: string | null | undefined): T {
    try {
      return parse(text ? JSON.parse(text) : undefined)
    } catch {
      return parse(undefined)
    }
  }
  const notify = () => listeners.forEach((listener) => listener())
  const storage = globalThis.localStorage as Storage | undefined

  globalThis.addEventListener?.('storage', (event) => {
    // 其他分頁改了設定。key 是 null 代表全部清除
    if (event.key !== key && event.key !== null) return
    value = read(event.newValue)
    notify()
  })

  const get = () => (value === undefined ? (value = read(storage?.getItem(key))) : value)
  return {
    get,
    set(next) {
      value = typeof next === 'function' ? (next as (current: T) => T)(get()) : next
      try {
        storage?.setItem(key, JSON.stringify(value))
      } catch {
        // 瀏覽器不允許儲存或空間已滿，這次仍然可以使用
      }
      notify()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

export const useStore = <T>(store: Store<T>): T => useSyncExternalStore(store.subscribe, store.get)
