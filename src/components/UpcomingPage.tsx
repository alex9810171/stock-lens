import { useMemo, useState } from 'react'
import { todayInTaipei } from '../lib/dates.ts'
import type { Directory } from '../lib/directory.ts'
import { formatPercent, formatPrice } from '../lib/format.ts'
import { loadMarketFile } from '../lib/marketFile.ts'
import { loadQuotesFile } from '../lib/quotes.ts'
import { IS_LOCAL } from '../lib/source.ts'
import { useStore } from '../lib/storage.ts'
import { describeDay, describeUpcoming, listUpcoming } from '../lib/upcoming.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { watchlists } from '../lib/watchlists.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { StockLink } from './QuoteTable.tsx'

const FILTERS = [
  { value: 'all' as const, label: '全部' },
  { value: 'watched' as const, label: '我的自選股' },
  { value: 'stock' as const, label: '個股' },
  { value: 'etf' as const, label: 'ETF' },
]

const SORTS = [
  { value: 'date' as const, label: '依日期' },
  { value: 'rate' as const, label: '依現金比例' },
]

/** 已公告的除權息，附上配息占股價的比例 */
export function UpcomingPage({ directory }: { directory: Directory }) {
  const { data: market, problem } = useLoaded(loadMarketFile)
  const { data: quotes } = useLoaded(loadQuotesFile)
  const lists = useStore(watchlists)
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('all')
  const [sort, setSort] = useState<(typeof SORTS)[number]['value']>('date')
  const today = todayInTaipei()

  const all = useMemo(
    () => listUpcoming(market?.upcoming ?? [], quotes ?? {}, directory.find, today),
    [market, quotes, directory, today],
  )
  const rows = useMemo(() => {
    const watched = new Set(lists.tw.flatMap(({ codes }) => codes))
    const shown = all.filter(({ code, info }) =>
      filter === 'all' ? true : filter === 'watched' ? watched.has(code) : info.kind === filter,
    )
    return sort === 'date' ? shown : shown.toSorted((a, b) => (b.rate ?? -1) - (a.rate ?? -1))
  }, [all, lists, filter, sort])

  return (
    <main className="stage">
      <div className="quote">
        <h1>即將除權息</h1>
        <div className="actions">
          {IS_LOCAL && (
            <a className="button" href="#/dividends">
              我的股利行事曆
            </a>
          )}
          <a className="button" href="#">
            ← 市場總覽
          </a>
        </div>
      </div>
      <div className="view">
        <div className="window">
          {problem && <p className="notice">{problem}</p>}
          <div className="window-head">
            <ChoiceButtons label="範圍" options={FILTERS} value={filter} onChange={setFilter} />
            <ChoiceButtons label="排序" options={SORTS} value={sort} onChange={setSort} />
          </div>
          {rows.length === 0 ? (
            !problem && (
              <p className="muted">
                {!market
                  ? '載入中…'
                  : filter === 'watched'
                    ? '自選股目前都沒有除權息公告。'
                    : '目前沒有公告。'}
              </p>
            )
          ) : (
            <>
              <p role="status">
                共 <b>{rows.length}</b> 筆
              </p>
              <DataTable
                flow
                headings={['股票', '日期', '每股內容', '現金占股價', '收盤價', '種類', '還有']}
                rows={rows.map((item) => ({
                  key: `${item.code}${item.date}`,
                  cells: [
                    <StockLink stock={item.info} />,
                    describeDay(item.date),
                    describeUpcoming(item),
                    item.rate === null ? '—' : formatPercent(item.rate),
                    formatPrice(item.close),
                    `除${item.kind}`,
                    item.days === 0 ? '今天' : `${item.days} 天`,
                  ],
                }))}
              />
            </>
          )}
          <p className="muted note">
            證交所和櫃買中心公告。要在除權息日的前一個交易日收盤時持有，才能領到。
            現金占股價是這一次的現金股利除以最新收盤價，不是全年殖利率。除息當天股價會扣掉股利，不是多賺的。
          </p>
        </div>
      </div>
    </main>
  )
}
