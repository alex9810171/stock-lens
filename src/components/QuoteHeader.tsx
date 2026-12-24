import type { Ref } from 'react'
import { directionOf, formatChange, formatPrice } from '../lib/format.ts'
import { changePercent, type DailyPrice } from '../lib/prices.ts'
import type { Stock } from '../lib/stocks.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { Icon } from './Icon.tsx'

interface Props {
  stock: Stock
  source: StockSource<DailyPrice[]>
  onAsk: () => void
  /** 關閉 AI 欄後，把焦點放回這個按鈕 */
  askRef: Ref<HTMLButtonElement>
}

/** 股票名稱和最新報價，切換功能時固定顯示 */
export function QuoteHeader({ stock, source: { state }, onAsk, askRef }: Props) {
  const latest = state.status === 'ready' ? state.data.at(-1) : undefined
  return (
    <div className="quote">
      <h1>
        {stock.name} <span className="code">{stock.code}</span>
      </h1>
      <button type="button" className="button primary ask" ref={askRef} onClick={onAsk}>
        <Icon name="chat" />問 AI
      </button>
      <p>
        <strong>{latest ? formatPrice(latest.close) : state.status === 'loading' ? '…' : '—'}</strong>
        {latest && (
          <>
            <span className={`pill ${directionOf(latest.change)}`}>
              {formatChange(latest.change, changePercent(latest))}
            </span>
            <span className="muted">{latest.date} 收盤</span>
          </>
        )}
      </p>
    </div>
  )
}
