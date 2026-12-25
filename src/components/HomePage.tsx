import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { stockOf, useUsNames, type Directory } from '../lib/directory.ts'
import { monthsBefore, todayInTaipei } from '../lib/dates.ts'
import {
  directionOf,
  formatAxisCount,
  formatDigits,
  formatGrowth,
  formatMoney,
  formatMove,
  formatPrice,
} from '../lib/format.ts'
import { HomePortfolios } from '../lib/localPages.tsx'
import { loadPrices } from '../lib/market.ts'
import {
  latestStocks,
  loadMarketFile,
  RANKINGS,
  rankStocks,
  summarizeIndex,
  toCloses,
  type IndexSummary,
  type RankingId,
} from '../lib/marketFile.ts'
import { MARKET_INDEXES, type MarketIndex } from '../lib/marketIndexes.ts'
import { loadQuotesFile, useQuotes } from '../lib/quotes.ts'
import { routeTo, routeToRanking, routeToSector } from '../lib/route.ts'
import type { IndexCells, MarketFile, QuotesFile } from '../lib/siteFiles.ts'
import { IS_LOCAL } from '../lib/source.ts'
import { marketLabel } from '../lib/stocks.ts'
import { useStore } from '../lib/storage.ts'
import { describeUpcoming, listUpcoming } from '../lib/upcoming.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useRates } from '../lib/useRates.ts'
import { useKeptScroll } from '../lib/useScroll.ts'
import { activeList, watchlists } from '../lib/watchlists.ts'
import { ChangeBar } from './ChangeBar.tsx'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { StockLink } from './QuoteTable.tsx'
import { StockRow } from './StockRow.tsx'

/** 市場首頁 */
export function HomePage({ directory }: { directory: Directory }) {
  const { data: market, problem } = useLoaded(loadMarketFile)
  const { data: quotes } = useLoaded(loadQuotesFile)
  const view = useRef<HTMLDivElement>(null)
  useKeptScroll(view, market !== null && quotes !== null)

  return (
    <main className="stage">
      <div className="quote">
        <h1>市場總覽</h1>
        <span className="muted">收盤後資料，不是即時報價</span>
        <div className="actions">
          <a className="button" href="#/screener">
            選股
          </a>
          {IS_LOCAL && (
            <a className="button" href="#/recurring">
              定期定額試算
            </a>
          )}
        </div>
      </div>
      <div className="view home" ref={view}>
        {problem && <p className="notice">{problem}</p>}
        <Indexes market={market} />
        <div className="home-columns">
          <Rankings quotes={quotes} directory={directory} />
          <Sectors market={market} />
          <Upcoming market={market} directory={directory} />
          <Mine directory={directory} />
        </div>
      </div>
    </main>
  )
}

/** 區塊的標題，點了看完整內容 */
const CardTitle = ({ href, children }: { href: string; children: ReactNode }) => (
  <h2 className="card-title">
    <a href={href}>
      {children}
      <span aria-hidden="true"> ›</span>
    </a>
  </h2>
)

/** 走勢縮圖和指數卡片只看最近一個月 */
const SPARK_DAYS = 22

function Indexes({ market }: { market: MarketFile | null }) {
  return (
    <div className="cards">
      {MARKET_INDEXES.map((index) => {
        if (index.market) return <TwIndexCard key={index.id} index={index} rows={market?.[index.market]} />
        if (!IS_LOCAL) return null
        return index.id === 'usdtwd' ? (
          <RateCard key={index.id} index={index} />
        ) : (
          <UsIndexCard key={index.id} index={index} />
        )
      })}
    </div>
  )
}

function TwIndexCard({ index, rows }: { index: MarketIndex; rows: IndexCells[] | undefined }) {
  const summary = useMemo(() => rows && summarizeIndex(toCloses(rows).slice(-SPARK_DAYS)), [rows])
  return <IndexCard index={index} summary={summary} />
}

function UsIndexCard({ index }: { index: MarketIndex }) {
  const { code } = index
  const [summary, setSummary] = useState<IndexSummary | null | undefined>(undefined)
  useEffect(() => {
    let current = true
    loadPrices(code, monthsBefore(todayInTaipei(), 2), true)
      .then((loaded) => current && setSummary(summarizeIndex((loaded?.rows ?? []).slice(-SPARK_DAYS))))
      .catch(() => current && setSummary(null))
    return () => {
      current = false
    }
  }, [code])
  return <IndexCard index={index} summary={summary} />
}

function RateCard({ index }: { index: MarketIndex }) {
  const { points, loading } = useRates(true)
  const summary = useMemo(
    () => summarizeIndex(points.slice(-SPARK_DAYS).map(({ date, rate }) => ({ date, close: rate }))),
    [points],
  )
  return <IndexCard index={index} summary={loading ? undefined : summary} />
}

/** summary 載入中是 undefined，沒有資料是 null */
function IndexCard({ index: { id, name, digits }, summary }: {
  index: MarketIndex
  summary: IndexSummary | null | undefined
}) {
  return (
    <a className="card index-card" href={`#/index/${id}`}>
      <h2>
        {name}
        <span aria-hidden="true"> ›</span>
      </h2>
      {summary ? (
        <>
          <strong>{formatDigits(summary.close, digits)}</strong>
          <span className={directionOf(summary.change)}>
            {formatMove(summary.change, summary.percent, digits)}
          </span>
          <Sparkline values={summary.closes} />
          <span className="muted">{summary.date}</span>
        </>
      ) : (
        <span className="muted">{summary === undefined ? '載入中…' : '目前沒有資料'}</span>
      )}
    </a>
  )
}

/** 小走勢圖，只看形狀，數字在旁邊 */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null
  const [low, high] = [Math.min(...values), Math.max(...values)]
  const points = values.map(
    (value, index) =>
      `${((index / (values.length - 1)) * 100).toFixed(1)} ${(28 - ((value - low) / (high - low || 1)) * 26).toFixed(1)}`,
  )
  return (
    <svg className="spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <path d={`M${points.join('L')}`} vectorEffect="non-scaling-stroke" />
    </svg>
  )
}

/** 首頁只列前幾名，完整的排行另外打開 */
const RANKING_LIMIT = 10

function Rankings({ quotes, directory }: { quotes: QuotesFile | null; directory: Directory }) {
  const [id, setId] = useState<RankingId>('up')
  const day = useMemo(() => (quotes ? latestStocks(quotes, directory.find) : null), [quotes, directory])
  const rows = useMemo(() => rankStocks(day?.rows ?? [], id), [day, id])
  return (
    <section className="card" aria-label="台股排行">
      <div className="card-head">
        <CardTitle href={routeToRanking(id)}>台股排行</CardTitle>
        <ChoiceButtons
          label="排行種類"
          options={RANKINGS.map(({ id: value, label }) => ({ value, label }))}
          value={id}
          onChange={setId}
        />
      </div>
      {!day || rows.length === 0 ? (
        <p className="muted">{day ? '目前沒有資料' : '載入中…'}</p>
      ) : (
        <>
          <DataTable
            flow
            headings={['股票', '收盤', '漲跌幅', id === 'volume' ? '成交量' : '成交金額']}
            rows={rows.slice(0, RANKING_LIMIT).map(({ stock, close, percent, volume, amount }) => ({
              key: stock.code,
              cells: [
                <StockLink stock={stock} />,
                formatPrice(close),
                <span className={directionOf(percent)}>{formatGrowth(percent)}</span>,
                id === 'volume' ? `${formatAxisCount(volume / 1000)}張` : formatMoney(amount),
              ],
            }))}
          />
          <p className="muted note">
            {day.date} 收盤，包含上市和上櫃。
            {(id === 'up' || id === 'down') && '只看個股，成交金額未滿 1,000 萬元的不列入。'}{' '}
            <a href={routeToRanking(id)}>看全部 {rows.length} 檔</a>
          </p>
        </>
      )}
    </section>
  )
}

function Sectors({ market }: { market: MarketFile | null }) {
  const sectors = market?.sectors
  const rows = useMemo(
    () => (sectors ? sectors.rows.toSorted((a, b) => b.percent - a.percent) : []),
    [sectors],
  )
  const largest = Math.max(...rows.map(({ percent }) => Math.abs(percent)), 1)
  return (
    <section className="card" aria-label="類股漲跌">
      <div className="card-head">
        <CardTitle href="#/sectors">上市類股漲跌</CardTitle>
      </div>
      {rows.length === 0 ? (
        <p className="muted">{market ? '目前沒有資料' : '載入中…'}</p>
      ) : (
        <>
          <ul className="sectors" tabIndex={0} aria-label="各類股漲跌幅，由高到低">
            {rows.map(({ name, percent }) => (
              <li key={name}>
                <a href={routeToSector(name)}>
                  <span>{name}</span>
                  <ChangeBar value={percent} largest={largest} />
                  <span className={directionOf(percent)}>{formatGrowth(percent)}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="muted note">
            {sectors!.date} 證交所類股指數，點類股看個股。 <a href="#/sectors">看家數和成交金額</a>
          </p>
        </>
      )}
    </section>
  )
}

const UPCOMING_LIMIT = 40

function Upcoming({ market, directory }: { market: MarketFile | null; directory: Directory }) {
  const today = todayInTaipei()
  const rows = listUpcoming(market?.upcoming ?? [], {}, directory.find, today)
  return (
    <section className="card" aria-label="即將除權息">
      <div className="card-head">
        <CardTitle href="#/upcoming">即將除權息</CardTitle>
        {IS_LOCAL && (
          <a className="link" href="#/dividends">
            我的股利行事曆
          </a>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="muted">{market ? '目前沒有公告' : '載入中…'}</p>
      ) : (
        <>
          <DataTable
            headings={['股票', '日期', '種類', '每股內容']}
            rows={rows.slice(0, UPCOMING_LIMIT).map((item) => ({
              key: `${item.code}${item.date}`,
              cells: [
                <StockLink stock={item.info} />,
                item.date.slice(5).replace('-', '/'),
                `除${item.kind}`,
                describeUpcoming(item),
              ],
            }))}
          />
          <p className="muted note">
            證交所和櫃買中心公告。 <a href="#/upcoming">看全部 {rows.length} 筆和占股價的比例</a>
          </p>
        </>
      )}
    </section>
  )
}

/** 自選股和投資組合摘要 */
function Mine({ directory }: { directory: Directory }) {
  const lists = useStore(watchlists)
  const codes = [
    ...activeList(lists, 'tw').codes.slice(0, 6),
    ...(IS_LOCAL ? activeList(lists, 'us').codes.slice(0, 6) : []),
  ]
  const quotes = useQuotes(codes)
  useUsNames(codes, directory)
  return (
    <section className="card" aria-label="我的自選股和投資組合">
      {HomePortfolios && (
        <Suspense>
          <HomePortfolios />
        </Suspense>
      )}
      <div className="card-head">
        <CardTitle href="#/watchlist">我的自選股</CardTitle>
      </div>
      {codes.length === 0 && <p className="muted">還沒有自選股。打開一檔股票，按星星就會加入。</p>}
      <div className="home-rows">
        {codes.map((code) => {
          const stock = stockOf(directory, code)
          return (
            <StockRow
              key={code}
              stock={stock}
              quote={quotes.get(code)}
              href={routeTo(code)}
              current={false}
              detail={`${code}・${marketLabel(stock)}`}
            />
          )
        })}
      </div>
    </section>
  )
}
