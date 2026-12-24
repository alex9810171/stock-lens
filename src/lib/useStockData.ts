import { useEffect, useState } from 'react'
import { monthsBefore, todayInTaipei } from './dates.ts'

export type StockData<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T }

/**
 * 載入一檔股票最近幾個月的資料，並處理載入中、錯誤和重試。
 * fetcher 要定義在元件外面，否則每次重新繪製都會再查詢一次。
 */
export function useStockData<T>(
  fetcher: (code: string, startDate: string, signal: AbortSignal) => Promise<T>,
  code: string,
  months: number,
): { state: StockData<T>; retry: () => void } {
  const [state, setState] = useState<StockData<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setState({ status: 'loading' })
    fetcher(code, monthsBefore(todayInTaipei(), months), controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setState({ status: 'ready', data })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return
        const message = error instanceof Error ? error.message : '資料載入失敗。'
        setState({ status: 'error', message })
      })
    return () => controller.abort()
  }, [fetcher, code, months, attempt])

  return { state, retry: () => setAttempt((count) => count + 1) }
}
