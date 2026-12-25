import { useMemo } from 'react'
import type { Directory } from '../lib/directory.ts'
import { directionOf, formatDigits, formatMove } from '../lib/format.ts'
import { HISTORY_MONTHS } from '../lib/history.ts'
import { loadIndexPrices } from '../lib/market.ts'
import { countDirections, latestStocks } from '../lib/marketFile.ts'
import { MARKET_INDEXES, type IndexId, type MarketIndex } from '../lib/marketIndexes.ts'
import { changePercent } from '../lib/prices.ts'
import { loadQuotesFile } from '../lib/quotes.ts'
import { routeToRanking } from '../lib/route.ts'
import { IS_LOCAL } from '../lib/source.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useStockData } from '../lib/useStockData.ts'
import { IndexChart } from './IndexChart.tsx'
import { LoadedData } from './LoadedData.tsx'
import { Tabs } from './Tabs.tsx'

const CANDLE = '空心是收漲，實心是收跌（與開盤相比）。'

function noteOf({ id, market }: MarketIndex): string {
  if (id === 'usdtwd') return '台灣銀行即期匯率的買賣中間價。數字上升代表美元變貴、台幣貶值。'
  if (!market) return `${CANDLE}日期是美東時間。指數不含股利。`
  return `${CANDLE}指數不含股利，成分股除息時會跟著下降。`
}

/** 大盤指數和匯率的詳情，上方的分頁可以切換 */
export function IndexPage({ id, directory }: { id: IndexId; directory: Directory }) {
  const index = MARKET_INDEXES.find((item) => item.id === id)!
  const source = useStockData(loadIndexPrices, index.code, HISTORY_MONTHS.prices, true)
  const latest = source.state.status === 'ready' ? source.state.data.at(-1) : undefined
  return (
    <main className="stage">
      <div className="quote">
        <h1>{index.name}</h1>
        <strong>
          {latest ? formatDigits(latest.close, index.digits) : source.state.status === 'loading' ? '…' : '—'}
        </strong>
        {latest && (
          <>
            <span className={`pill ${directionOf(latest.change)}`}>
              {formatMove(latest.change, changePercent(latest), index.digits)}
            </span>
            <span className="muted">
              {!index.market && id !== 'usdtwd' && '美東 '}
              {latest.date}
            </span>
          </>
        )}
        <div className="actions">
          <a className="button" href="#">
            ← 市場總覽
          </a>
        </div>
      </div>
      <Tabs
        label="指數和匯率"
        items={MARKET_INDEXES.filter(({ market }) => IS_LOCAL || market).map((item) => ({
          key: item.id,
          label: item.name,
          href: `#/index/${item.id}`,
          current: item.id === id,
        }))}
      />
      <div className="view">
        <LoadedData source={source} name={index.name} emptyText="目前沒有資料。">
          {(prices) => (
            <IndexChart
              key={id}
              name={index.name}
              prices={prices}
              digits={index.digits}
              volume={index.market ? 'money' : 'shares'}
              line={id === 'usdtwd'}
              note={noteOf(index)}
            />
          )}
        </LoadedData>
        {index.market && <BreadthSection market={index.market} directory={directory} />}
      </div>
    </main>
  )
}

/** 這個市場當天有幾家上漲、幾家下跌。指數受大型股影響，和多數股票的方向可能不同 */
function BreadthSection({ market, directory }: { market: 'twse' | 'tpex'; directory: Directory }) {
  const { data: quotes } = useLoaded(loadQuotesFile)
  const { date, count } = useMemo(() => {
    const day = latestStocks(quotes ?? {}, directory.find)
    return { date: day.date, count: countDirections(day.rows.filter(({ stock }) => stock.market === market)) }
  }, [quotes, directory, market])
  if (count.up + count.flat + count.down === 0) return null
  const name = market === 'twse' ? '上市' : '上櫃'
  return (
    <section className="detail-section" aria-label="漲跌家數">
      <h2>{name}公司漲跌家數</h2>
      <div className="breadth" aria-hidden="true">
        {(['up', 'flat', 'down'] as const).map(
          (kind) => count[kind] > 0 && <span key={kind} className={kind} style={{ flexGrow: count[kind] }} />,
        )}
      </div>
      <ul className="breadth-counts">
        <li>
          <a href={routeToRanking('up', market)}>
            上漲 <b className="up">{count.up}</b> 家 ›
          </a>
        </li>
        <li>
          平盤 <b>{count.flat}</b> 家
        </li>
        <li>
          <a href={routeToRanking('down', market)}>
            下跌 <b className="down">{count.down}</b> 家 ›
          </a>
        </li>
        <li>
          <a href={routeToRanking('amount', market)}>看成交金額排行 ›</a>
        </li>
      </ul>
      <p className="muted note">
        {date} 收盤，只算普通股，不含 ETF、特別股和存託憑證
        {count.unknown > 0 && `。另有 ${count.unknown} 家因除權息等原因沒有參考價，不計漲跌`}。
      </p>
    </section>
  )
}
