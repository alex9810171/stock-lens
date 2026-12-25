import { useEffect, useMemo, useState } from 'react'
import { loadAdjustedPrices, type AdjustedPrices } from './market.ts'

export interface SeriesResult {
  /** 已經載入的股票 */
  data: Map<string, AdjustedPrices>
  /** 載入失敗的原因 */
  errors: Map<string, string>
  loading: boolean
  retry: () => void
}

/** 同時載入幾檔股票的股價和還原價，先回來的先使用 */
export function useSeries(codes: string[], months?: number): SeriesResult {
  const [data, setData] = useState(new Map<string, AdjustedPrices>())
  const [errors, setErrors] = useState(new Map<string, string>())
  const [attempt, setAttempt] = useState(0)
  const key = codes.join()

  useEffect(() => {
    let current = true
    setErrors(new Map())
    for (const code of key ? key.split(',') : []) {
      loadAdjustedPrices(code, months)
        .then((series) => {
          if (!current) return
          setData((known) => (known.get(code) === series ? known : new Map(known).set(code, series)))
        })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : '資料載入失敗。'
          if (current) setErrors((known) => new Map(known).set(code, message))
        })
    }
    return () => {
      current = false
    }
  }, [key, months, attempt])

  return useMemo(
    () => ({
      data,
      errors,
      loading: codes.some((code) => !data.has(code) && !errors.has(code)),
      retry: () => setAttempt((count) => count + 1),
    }),
    [data, errors, key],
  )
}
