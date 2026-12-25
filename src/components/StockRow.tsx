import { directionOf, formatGrowth, formatPrice } from '../lib/format.ts'
import type { Quote } from '../lib/quotes.ts'
import type { Stock } from '../lib/stocks.ts'

interface Props {
  stock: Stock
  /** 載入中是 undefined，沒有資料是 null */
  quote: Quote | null | undefined
  href: string
  current: boolean
  /** 名稱下方的小字，省略時是代號 */
  detail?: string
}

/** 左側清單的一檔股票：名稱、代號、最新價和漲跌幅 */
export function StockRow({ stock, quote, href, current, detail = stock.code }: Props) {
  return (
    <a className="row" href={href} aria-current={current ? 'page' : undefined}>
      <b>{stock.name}</b>
      <span className="row-price">{quote ? formatPrice(quote.close) : quote === null ? '—' : '…'}</span>
      <span className="muted">{detail}</span>
      <span className={`row-change ${directionOf(quote?.percent ?? null)}`}>
        {quote ? formatGrowth(quote.percent) : ''}
      </span>
    </a>
  )
}
