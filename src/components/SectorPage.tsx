import { useMemo, useState } from 'react'
import type { Directory } from '../lib/directory.ts'
import { directionOf, formatGrowth, formatMoney, formatPrice } from '../lib/format.ts'
import { HISTORY_MONTHS } from '../lib/history.ts'
import { loadIndexPrices } from '../lib/market.ts'
import {
  countDirections,
  latestStocks,
  loadMarketFile,
  RANKINGS,
  sortStocks,
  type RankedStock,
  type RankingId,
} from '../lib/marketFile.ts'
import { industriesOf, SECTOR_CODES } from '../lib/marketIndexes.ts'
import { loadQuotesFile } from '../lib/quotes.ts'
import { routeToSector } from '../lib/route.ts'
import { IS_LOCAL } from '../lib/source.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useStockData } from '../lib/useStockData.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { IndexChart } from './IndexChart.tsx'
import { LoadedData } from './LoadedData.tsx'
import { QuoteTable } from './QuoteTable.tsx'
import { ChangeBar } from './ChangeBar.tsx'

const SORTS: { value: 'up' | 'down' | 'amount'; label: string }[] = [
  { value: 'up', label: '漲幅' },
  { value: 'down', label: '跌幅' },
  { value: 'amount', label: '成交金額' },
]

/** 上市個股，類股指數只包含上市公司 */
function useListed(directory: Directory): RankedStock[] | null {
  const { data: quotes } = useLoaded(loadQuotesFile)
  return useMemo(
    () =>
      quotes && directory.status !== 'loading'
        ? latestStocks(quotes, directory.find).rows.filter(
            ({ stock }) => stock.market === 'twse' && stock.kind === 'stock',
          )
        : null,
    [quotes, directory],
  )
}

const membersOf = (stocks: RankedStock[], sector: string) => {
  const industries = industriesOf(sector)
  return stocks.filter(({ stock }) => stock.industry && industries.includes(stock.industry))
}

/** 全部類股的漲跌、家數和成交金額 */
export function SectorsPage({ directory }: { directory: Directory }) {
  const { data: market, problem } = useLoaded(loadMarketFile)
  const listed = useListed(directory)
  const [sort, setSort] = useState<(typeof SORTS)[number]['value']>('up')
  const sectors = market?.sectors
  const rows = useMemo(() => {
    const all = (sectors?.rows ?? []).map((sector) => {
      const members = listed && membersOf(listed, sector.name)
      return {
        ...sector,
        count: members && countDirections(members),
        amount: members?.reduce((sum, { amount }) => sum + amount, 0) ?? 0,
      }
    })
    if (sort === 'amount') return all.sort((a, b) => b.amount - a.amount)
    return all.sort((a, b) => (sort === 'up' ? b.percent - a.percent : a.percent - b.percent))
  }, [sectors, listed, sort])
  const largest = Math.max(...rows.map(({ percent }) => Math.abs(percent)), 1)

  return (
    <main className="stage">
      <div className="quote">
        <h1>上市類股漲跌</h1>
        {sectors && <span className="muted">{sectors.date} 收盤</span>}
        <div className="actions">
          <a className="button" href="#">
            ← 市場總覽
          </a>
        </div>
      </div>
      <div className="view">
        <div className="window">
          {problem && <p className="notice">{problem}</p>}
          <div className="window-head">
            <ChoiceButtons label="排序" options={SORTS} value={sort} onChange={setSort} />
          </div>
          {rows.length === 0 ? (
            !problem && <p className="muted">{market ? '目前沒有資料' : '載入中…'}</p>
          ) : (
            <DataTable
              flow
              headings={['類股', '漲跌幅', '', '上漲', '平盤', '下跌', '成交金額', '指數']}
              rows={rows.map(({ name, close, percent, count, amount }) => ({
                key: name,
                cells: [
                  <a href={routeToSector(name)}>{name}</a>,
                  <span className={directionOf(percent)}>{formatGrowth(percent)}</span>,
                  <ChangeBar value={percent} largest={largest} wide />,
                  <span className="up">{count?.up ?? '…'}</span>,
                  count?.flat ?? '…',
                  <span className="down">{count?.down ?? '…'}</span>,
                  count ? formatMoney(amount) : '…',
                  formatPrice(close),
                ],
              }))}
            />
          )}
          <p className="muted note">
            指數和漲跌幅是證交所的類股指數。家數和成交金額依公司登記的產業合計，不含
            ETF。電子工業和化學生技醫療是由其他類股合起來的，所以會重複計算。點類股名稱看走勢和個股。
          </p>
        </div>
      </div>
    </main>
  )
}

/** 一個類股的走勢和所有個股 */
export function SectorPage({ name, directory }: { name: string; directory: Directory }) {
  const { data: market, problem } = useLoaded(loadMarketFile)
  const listed = useListed(directory)
  const [sort, setSort] = useState<RankingId>('up')
  const members = useMemo(() => sortStocks(membersOf(listed ?? [], name), sort), [listed, name, sort])
  const sector = market?.sectors?.rows.find((item) => item.name === name)
  const code = SECTOR_CODES[name]

  return (
    <main className="stage">
      <div className="quote">
        <h1>{name}類股</h1>
        {sector && (
          <>
            <strong>{formatPrice(sector.close)}</strong>
            <span className={`pill ${directionOf(sector.percent)}`}>{formatGrowth(sector.percent)}</span>
            <span className="muted">{market!.sectors!.date}</span>
          </>
        )}
        <div className="actions">
          <a className="button" href="#/sectors">
            ← 全部類股
          </a>
        </div>
      </div>
      <div className="view">
        {problem && <p className="notice">{problem}</p>}
        {IS_LOCAL && code && <SectorChart name={name} code={code} />}
        <section className="detail-section" aria-label={`${name}類股的個股`}>
          <div className="window-head">
            <h2>
              上市個股{members.length > 0 && <span className="muted">（{members.length} 檔）</span>}
            </h2>
            <ChoiceButtons
              label="排序"
              options={RANKINGS.map(({ id: value, label }) => ({ value, label }))}
              value={sort}
              onChange={setSort}
            />
          </div>
          {members.length > 0 ? (
            <QuoteTable key={sort} rows={members} />
          ) : (
            <p className="muted">{listed ? '找不到這個類股的個股。' : '載入中…'}</p>
          )}
          <p className="muted note">
            依公司登記的產業分類，當天沒有成交的不列入。
            {IS_LOCAL && !code && '這個類股沒有歷史指數，所以沒有走勢圖。'}
          </p>
        </section>
      </div>
    </main>
  )
}

function SectorChart({ name, code }: { name: string; code: string }) {
  const source = useStockData(loadIndexPrices, code, HISTORY_MONTHS.prices, true)
  return (
    <LoadedData source={source} name="類股指數" emptyText="沒有這個類股的歷史指數。">
      {(prices) => (
        <IndexChart
          name={`${name}類股指數`}
          prices={prices}
          note="空心是收漲，實心是收跌（與開盤相比）。指數不含股利。來源有少數幾天的數字明顯錯誤，已經略過不畫。"
        />
      )}
    </LoadedData>
  )
}
