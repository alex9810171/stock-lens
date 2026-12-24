import { useEffect, useState } from 'react'
import { monthsBefore, todayInTaipei } from './dates.ts'

export type StockData<T> =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: T }

export interface StockSource<T> {
  state: StockData<T>
  retry: () => void
}

/**
 * 載入一檔股票最近幾個月的資料，並處理載入中、錯誤和重試。
 * fetcher 要定義在元件外面，否則每次重新繪製都會再查詢一次。
 */
export function useStockData<T>(
  fetcher: (code: string, startDate: string) => Promise<T>,
  code: string,
  months: number,
): StockSource<T> {
  const [state, setState] = useState<StockData<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    // 切換股票後才回來的舊結果要忽略
    let current = true
    setState({ status: 'loading' })
    fetcher(code, monthsBefore(todayInTaipei(), months))
      .then((data) => {
        if (current) setState({ status: 'ready', data })
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : '資料載入失敗。'
        if (current) setState({ status: 'error', message })
      })
    return () => {
      current = false
    }
  }, [fetcher, code, months, attempt])

  return { state, retry: () => setAttempt((count) => count + 1) }
}
