import type { Stock } from '../lib/stocks.ts'
import { PriceSection } from './PriceSection.tsx'

interface Props {
  stock: Stock
  /** 走勢圖顯示最近幾個月 */
  months: number
  onMonthsChange: (months: number) => void
}

export function StockView({ stock, months, onMonthsChange }: Props) {
  return (
    <main>
      <h1>
        {stock.name} <span className="code">{stock.code}</span>
      </h1>
      <PriceSection stock={stock} months={months} onMonthsChange={onMonthsChange} />
    </main>
  )
}
