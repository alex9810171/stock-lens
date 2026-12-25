import { useEffect, useState } from 'react'
import { monthsBefore, todayInTaipei } from './dates.ts'
import type { Loader } from './market.ts'

export type StockData<T> =
  | { status: 'loading' }
  /** 還沒查詢。點進該功能時才會載入。 */
  | { status: 'idle' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T; notice?: string }

export interface StockSource<T> {
  state: StockData<T>
  retry: () => void
}

/**
 * 載入一檔股票最近幾個月的資料，並處理載入中、錯誤和重試。
 * loader 要定義在元件外面，否則每次重新繪製都會再查詢一次。
 */
export function useStockData<T>(
  loader: Loader<T>,
  code: string,
  months: number,
  withHistory: boolean,
  /** false 代表這檔股票沒有這項資料，不必查詢 */
  exists = true,
): StockSource<T[]> {
  const [state, setState] = useState<StockData<T[]>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    // 切換股票後才回來的舊結果要忽略
    let current = true
    if (!exists) {
      setState({ status: 'ready', data: [] })
      return
    }
    setState({ status: 'loading' })
    loader(code, monthsBefore(todayInTaipei(), months), withHistory)
      .then((loaded) => {
        if (!current) return
        if (loaded) setState({ status: 'ready', data: loaded.rows, notice: loaded.notice })
        else setState({ status: 'idle' })
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : '資料載入失敗。'
        if (current) setState({ status: 'error', message })
      })
    return () => {
      current = false
    }
  }, [loader, code, months, withHistory, exists, attempt])

  return { state, retry: () => setAttempt((count) => count + 1) }
}
