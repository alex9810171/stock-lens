import type { ReactNode } from 'react'
import { useStockData } from '../lib/useStockData.ts'

interface Props<T> {
  /** 要定義在元件外面，原因見 useStockData */
  fetcher: (code: string, startDate: string) => Promise<T[]>
  code: string
  /** 載入最近幾個月的資料 */
  months: number
  /** 資料名稱，用在載入中的訊息 */
  name: string
  emptyText: string
  /** 只在有資料時呼叫 */
  children: (rows: T[]) => ReactNode
}

/** 載入資料，並顯示載入中、錯誤和沒有資料的訊息 */
export function LoadedData<T>({ fetcher, code, months, name, emptyText, children }: Props<T>) {
  const { state, retry } = useStockData(fetcher, code, months)

  if (state.status === 'loading') {
    return (
      <p className="message" role="status">
        正在載入{name}…
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="message" role="alert">
        <p>{state.message}</p>
        <button type="button" onClick={retry}>
          重新載入
        </button>
      </div>
    )
  }
  if (state.data.length === 0) return <p className="message">{emptyText}</p>
  return children(state.data)
}
