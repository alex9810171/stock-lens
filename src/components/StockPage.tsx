import { useEffect, useRef, useState } from 'react'
import type { ViewId } from '../lib/route.ts'
import type { Stock } from '../lib/stocks.ts'
import { useStock } from '../lib/useStock.ts'
import { Assistant } from './Assistant.tsx'
import { EpsSection } from './EpsSection.tsx'
import { InstitutionalSection } from './InstitutionalSection.tsx'
import { PriceSection } from './PriceSection.tsx'
import { QuoteHeader } from './QuoteHeader.tsx'
import { RevenueSection } from './RevenueSection.tsx'
import { SideMenu } from './SideMenu.tsx'
import { ValuationSection } from './ValuationSection.tsx'

interface Props {
  stock: Stock
  view: ViewId
  /** 走勢圖顯示最近幾個月 */
  months: number
  onMonthsChange: (months: number) => void
}

/** 左側功能選單、中間視窗、右側 AI 欄 */
export function StockPage({ stock, view, months, onMonthsChange }: Props) {
  const sources = useStock(stock.code, view)
  // 只影響放不下三欄的寬度，寬螢幕的 AI 欄會一直顯示
  const [asking, setAsking] = useState(false)
  const askButton = useRef<HTMLButtonElement>(null)

  function closeAssistant() {
    setAsking(false)
    askButton.current?.focus()
  }

  useEffect(() => {
    if (!asking) return
    const handleKeyDown = (event: KeyboardEvent) => {
      // 注音等輸入法用 Esc 取消選字時不關閉
      if (event.key === 'Escape' && !event.isComposing) closeAssistant()
    }
    addEventListener('keydown', handleKeyDown)
    return () => removeEventListener('keydown', handleKeyDown)
  }, [asking])

  return (
    <>
      <SideMenu code={stock.code} view={view} sources={sources} />
      <main className="stage">
        <QuoteHeader
          stock={stock}
          source={sources.prices}
          onAsk={() => setAsking(true)}
          askRef={askButton}
        />
        <div className="view" key={view}>
          {view === 'overview' && (
            <PriceSection
              stock={stock}
              sources={sources}
              months={months}
              onMonthsChange={onMonthsChange}
            />
          )}
          {view === 'valuation' && <ValuationSection source={sources.valuations} />}
          {view === 'revenue' && <RevenueSection source={sources.revenue} />}
          {view === 'eps' && <EpsSection source={sources.eps} />}
          {view === 'institutional' && <InstitutionalSection source={sources.institutional} />}
        </div>
      </main>
      {asking && <div className="backdrop" onClick={closeAssistant} />}
      <Assistant stock={stock} view={view} open={asking} onClose={closeAssistant} />
    </>
  )
}
