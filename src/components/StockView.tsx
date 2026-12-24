import type { Stock } from '../lib/stocks.ts'
import { EpsSection } from './EpsSection.tsx'
import { InstitutionalSection } from './InstitutionalSection.tsx'
import { PriceSection } from './PriceSection.tsx'
import { RevenueSection } from './RevenueSection.tsx'
import { ValuationSection } from './ValuationSection.tsx'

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
      <div className="sections">
        <ValuationSection code={stock.code} />
        <RevenueSection code={stock.code} />
        <EpsSection code={stock.code} />
        <InstitutionalSection code={stock.code} />
      </div>
    </main>
  )
}
