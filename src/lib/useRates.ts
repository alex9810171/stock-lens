import { useEffect, useState } from 'react'
import { fetchRates } from './finmind.ts'
import type { RatePoint } from './portfolioHistory.ts'

const START = '2005-01-01'

export interface Rates {
  points: RatePoint[]
  loading: boolean
  /** 最新匯率。還沒載入或載入失敗時是 undefined */
  latest?: RatePoint
  /** 某一天或之前最近的匯率。比第一筆更早時用第一筆 */
  on: (date: string) => number | undefined
}

const EMPTY: Rates = { points: [], loading: false, on: () => undefined }

export function toRates(points: RatePoint[]): Rates {
  return {
    points,
    loading: false,
    latest: points.at(-1),
    on: (date) => (points.findLast((point) => point.date <= date) ?? points[0])?.rate,
  }
}

/** 美元兌台幣匯率。沒有美股時不必查詢 */
export function useRates(needed: boolean): Rates {
  const [rates, setRates] = useState<Rates>({ ...EMPTY, loading: needed })
  useEffect(() => {
    if (!needed) return
    let current = true
    setRates((known) => ({ ...known, loading: known.points.length === 0 }))
    fetchRates(START)
      .then((points) => current && setRates(toRates(points)))
      .catch(() => current && setRates((known) => ({ ...known, loading: false })))
    return () => {
      current = false
    }
  }, [needed])
  return rates
}
