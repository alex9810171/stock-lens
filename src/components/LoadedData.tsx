import type { ReactNode } from 'react'
import type { StockSource } from '../lib/useStockData.ts'

interface Props<T> {
  source: StockSource<T[]>
  /** 資料名稱，用在載入中的訊息 */
  name: string
  emptyText: string
  /** 只在有資料時呼叫 */
  children: (rows: T[]) => ReactNode
}

/** 顯示載入中、錯誤和沒有資料的訊息，有資料時才顯示內容 */
export function LoadedData<T>({ source: { state, retry }, name, emptyText, children }: Props<T>) {
  if (state.status === 'loading' || state.status === 'idle') {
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
        <button type="button" className="button" onClick={retry}>
          重新載入
        </button>
      </div>
    )
  }
  if (state.data.length === 0) return <p className="message">{emptyText}</p>
  return (
    <>
      {state.notice && (
        <p className="notice" role="status">
          {state.notice}
          <button type="button" onClick={retry}>
            重新載入
          </button>
        </p>
      )}
      {children(state.data)}
    </>
  )
}
