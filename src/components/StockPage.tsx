import { lazy, Suspense, useMemo, useState } from 'react'
import { stockTopic } from '../lib/aiTopics.ts'
import type { Directory } from '../lib/directory.ts'
import { marketLabel } from '../lib/stocks.ts'
import {
  CompareSection,
  DividendSection,
  FinancialSection,
  MarginSection,
} from '../lib/localPages.tsx'
import { routeTo, viewsFor, type ViewId } from '../lib/route.ts'
import type { Stock } from '../lib/stocks.ts'
import { useStock } from '../lib/useStock.ts'
import { Assistant } from './Assistant.tsx'
import { PriceSection } from './PriceSection.tsx'
import { QuoteHeader } from './QuoteHeader.tsx'
import { Tabs } from './Tabs.tsx'

// 走勢圖以外的分頁點開才載入，第一次打開網站比較快，手機也比較省流量
const ValuationSection = lazy(() =>
  import('./ValuationSection.tsx').then((module) => ({ default: module.ValuationSection })),
)
const RevenueSection = lazy(() =>
  import('./RevenueSection.tsx').then((module) => ({ default: module.RevenueSection })),
)
const EpsSection = lazy(() =>
  import('./EpsSection.tsx').then((module) => ({ default: module.EpsSection })),
)
const InstitutionalSection = lazy(() =>
  import('./InstitutionalSection.tsx').then((module) => ({ default: module.InstitutionalSection })),
)

interface Props {
  stock: Stock
  view: ViewId
  from?: 'etf' | 'portfolio'
  directory: Directory
  /** 「問 AI」欄是否展開 */
  asking: boolean
  onCloseAssistant: () => void
}

/** 中間的個股內容和右側的「問 AI」 */
export function StockPage(props: Props) {
  const { stock, view: requested, from, directory, asking, onCloseAssistant } = props
  const views = viewsFor(stock)
  // 這檔股票沒有這個分頁時（例如 ETF 沒有月營收），顯示走勢圖
  const view = views.some(({ id }) => id === requested) ? requested : 'overview'
  const sources = useStock(stock, view)
  // 展開過才載入，收合後保留對話
  const [asked, setAsked] = useState(asking)
  if (asking && !asked) setAsked(true)
  const topic = useMemo(() => stockTopic(stock, view), [stock, view])

  return (
    <>
      <main className="stage">
        <QuoteHeader stock={stock} source={sources.prices} from={from} directory={directory} />
        <Tabs
          label={`${stock.name}（${marketLabel(stock)}）的內容`}
          items={views.map(({ id, label }) => ({
            key: id,
            label,
            href: routeTo(stock.code, id, from),
            current: id === view,
          }))}
        />
        <div className="view" key={view}>
          <Suspense fallback={<p className="message">載入中…</p>}>
            {view === 'overview' && <PriceSection stock={stock} sources={sources} />}
            {view === 'valuation' && (
              <ValuationSection source={sources.valuations} prices={sources.prices} />
            )}
            {view === 'revenue' && <RevenueSection source={sources.revenue} />}
            {view === 'eps' && <EpsSection source={sources.eps} />}
            {view === 'institutional' && <InstitutionalSection source={sources.institutional} />}
            {view === 'margin' && MarginSection && <MarginSection source={sources.margin} />}
            {view === 'dividends' && DividendSection && (
              <DividendSection
                stock={stock}
                dividends={sources.dividends}
                prices={sources.prices}
              />
            )}
            {view === 'financials' && FinancialSection && (
              <FinancialSection source={sources.financials} />
            )}
            {view === 'compare' && CompareSection && (
              <CompareSection stock={stock} directory={directory} />
            )}
          </Suspense>
        </div>
      </main>
      {asked && <Assistant topic={topic} open={asking} onClose={onCloseAssistant} />}
    </>
  )
}
