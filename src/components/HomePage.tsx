import { Suspense, useEffect, useMemo, useState } from 'react'
import { loadUs, type Directory } from '../lib/directory.ts'
import { monthsBefore, todayInTaipei } from '../lib/dates.ts'
import {
  directionOf,
  formatAxisCount,
  formatGrowth,
  formatMoney,
  formatPrice,
  formatSigned,
} from '../lib/format.ts'
import { HomePortfolios } from '../lib/localPages.tsx'
import { loadPrices } from '../lib/market.ts'
import {
  loadMarketFile,
  RANKINGS,
  rankStocks,
  summarizeIndex,
  toCloses,
  type IndexSummary,
  type RankingId,
} from '../lib/marketFile.ts'
import { loadQuotesFile, useQuotes } from '../lib/quotes.ts'
import { routeTo } from '../lib/route.ts'
import type { MarketFile, QuotesFile, UpcomingDividend } from '../lib/siteFiles.ts'
import { IS_LOCAL } from '../lib/source.ts'
import { marketLabel } from '../lib/stocks.ts'
import { useStore } from '../lib/storage.ts'
import { useRates } from '../lib/useRates.ts'
import { activeList, watchlists } from '../lib/watchlists.ts'
import { stockOf } from '../lib/directory.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { StockRow } from './StockRow.tsx'

/** 市場首頁 */
export function HomePage({ directory }: { directory: Directory }) {
  const [market, setMarket] = useState<MarketFile | null>(null)
  const [quotes, setQuotes] = useState<QuotesFile | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    let current = true
    loadMarketFile()
      .then((file) => current && setMarket(file))
      .catch((error: unknown) => current && setProblem(error instanceof Error ? error.message : '載入失敗。'))
    loadQuotesFile()
      .then((file) => current && setQuotes(file))
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [])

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
      <div className="view home">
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

const US_INDEXES = [
  { code: '^GSPC', name: 'S&P 500' },
  { code: '^IXIC', name: '那斯達克' },
]

/** 走勢縮圖和指數卡片只看最近一個月 */
const SPARK_DAYS = 22

function Indexes({ market }: { market: MarketFile | null }) {
  const tw = useMemo(
    () => [
      { name: '加權指數', summary: market && summarizeIndex(toCloses(market.twse).slice(-SPARK_DAYS)) },
      { name: '櫃買指數', summary: market && summarizeIndex(toCloses(market.tpex).slice(-SPARK_DAYS)) },
    ],
    [market],
  )
  return (
    <div className="cards">
      {tw.map(({ name, summary }) => (
        <IndexCard key={name} name={name} summary={summary} loading={market === null} />
      ))}
      {IS_LOCAL && US_INDEXES.map((item) => <UsIndexCard key={item.code} {...item} />)}
      {IS_LOCAL && <RateCard />}
    </div>
  )
}

function UsIndexCard({ code, name }: { code: string; name: string }) {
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
  return <IndexCard name={name} summary={summary ?? null} loading={summary === undefined} />
}

function RateCard() {
  const { points, loading } = useRates(true)
  const summary = useMemo(
    () => summarizeIndex(points.slice(-SPARK_DAYS).map(({ date, rate }) => ({ date, close: rate }))),
    [points],
  )
  return <IndexCard name="美元／台幣" summary={summary} loading={loading} digits={3} />
}

function IndexCard({ name, summary, loading, digits = 2 }: {
  name: string
  summary: IndexSummary | null
  loading: boolean
  digits?: number
}) {
  return (
    <section className="card index-card" aria-label={name}>
      <h2>{name}</h2>
      {summary ? (
        <>
          <strong>{digits === 2 ? formatPrice(summary.close) : summary.close.toFixed(digits)}</strong>
          <span className={directionOf(summary.change)}>
            {summary.change === null
              ? '—'
              : `${digits === 2 ? formatSigned(summary.change) : formatSignedDigits(summary.change, digits)}（${formatGrowth(summary.percent)}）`}
          </span>
          <Sparkline values={summary.closes} />
          <span className="muted">{summary.date}</span>
        </>
      ) : (
        <p className="muted">{loading ? '載入中…' : '目前沒有資料'}</p>
      )}
    </section>
  )
}

const formatSignedDigits = (value: number, digits: number) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(digits)}`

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

function Rankings({ quotes, directory }: { quotes: QuotesFile | null; directory: Directory }) {
  const [id, setId] = useState<RankingId>('up')
  const ranking = useMemo(
    () => (quotes ? rankStocks(quotes, directory.find, id) : null),
    [quotes, directory, id],
  )
  return (
    <section className="card" aria-label="台股排行">
      <div className="card-head">
        <h2>台股排行</h2>
        <ChoiceButtons
          label="排行種類"
          options={RANKINGS.map(({ id: value, label }) => ({ value, label }))}
          value={id}
          onChange={setId}
        />
      </div>
      {!ranking || ranking.rows.length === 0 ? (
        <p className="muted">{ranking ? '目前沒有資料' : '載入中…'}</p>
      ) : (
        <>
          <DataTable
            flow
            headings={['股票', '收盤', '漲跌幅', id === 'volume' ? '成交量' : '成交金額']}
            rows={ranking.rows.map(({ stock, close, percent, volume, amount }) => ({
              key: stock.code,
              cells: [
                <>
                  <a href={routeTo(stock.code)}>{stock.name}</a>{' '}
                  <span className="muted">{stock.code}</span>
                </>,
                formatPrice(close),
                <span className={directionOf(percent)}>{formatGrowth(percent)}</span>,
                id === 'volume' ? `${formatAxisCount(volume / 1000)}張` : formatMoney(amount),
              ],
            }))}
          />
          <p className="muted note">
            {ranking.date} 收盤，包含上市和上櫃。
            {(id === 'up' || id === 'down') && '只看個股，成交金額未滿 1,000 萬元的不列入。'}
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
        <h2>上市類股漲跌</h2>
      </div>
      {rows.length === 0 ? (
        <p className="muted">{market ? '目前沒有資料' : '載入中…'}</p>
      ) : (
        <>
          <ul className="sectors" tabIndex={0} aria-label="各類股漲跌幅，由高到低">
            {rows.map(({ name, percent }) => (
              <li key={name}>
                <span>{name}</span>
                <span className="sector-bar">
                  <span
                    className={percent < 0 ? 'negative' : ''}
                    style={{ width: `${(Math.abs(percent) / largest) * 50}%` }}
                  />
                </span>
                <span className={directionOf(percent)}>{formatGrowth(percent)}</span>
              </li>
            ))}
          </ul>
          <p className="muted note">{sectors!.date} 證交所類股指數</p>
        </>
      )}
    </section>
  )
}

const UPCOMING_LIMIT = 40

function describeUpcoming({ cash, stock, rights }: UpcomingDividend): string {
  const parts = [
    cash !== null && `現金 ${Number(cash.toFixed(4))} 元`,
    stock !== null && `配股 ${Number((stock * 1000).toFixed(2))} 股／張`,
    rights !== null && '現金增資',
  ].filter((part) => part !== false)
  return parts.join('、') || '尚未公告'
}

function Upcoming({ market, directory }: { market: MarketFile | null; directory: Directory }) {
  const today = todayInTaipei()
  // 名單包含已經除權息的，只列今天以後，而且網站查得到的股票
  const rows = (market?.upcoming ?? []).filter(({ date, code }) => date >= today && directory.find(code))
  return (
    <section className="card" aria-label="即將除權息">
      <div className="card-head">
        <h2>即將除權息</h2>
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
                <>
                  <a href={routeTo(item.code)}>{item.name}</a> <span className="muted">{item.code}</span>
                </>,
                item.date.slice(5).replace('-', '/'),
                `除${item.kind}`,
                describeUpcoming(item),
              ],
            }))}
          />
          <p className="muted note">
            證交所和櫃買中心公告
            {rows.length > UPCOMING_LIMIT && `，共 ${rows.length} 筆，只列出最近的 ${UPCOMING_LIMIT} 筆`}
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
  const isUnknown = codes.some((code) => !directory.find(code))
  useEffect(() => {
    if (isUnknown && directory.status === 'ready') loadUs()
  }, [isUnknown, directory.status])
  return (
    <section className="card" aria-label="我的自選股和投資組合">
      {HomePortfolios && (
        <Suspense>
          <HomePortfolios />
        </Suspense>
      )}
      <div className="card-head">
        <h2>我的自選股</h2>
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
