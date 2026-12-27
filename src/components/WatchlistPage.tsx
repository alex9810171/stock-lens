import { useMemo, useState, type ReactNode } from 'react'
import { todayInTaipei } from '../lib/dates.ts'
import { stockOf, useUsNames, type Directory } from '../lib/directory.ts'
import { directionOf, formatGrowth, formatMonth, formatPercent, formatPrice } from '../lib/format.ts'
import { loadMarketFile, loadScreenerFile } from '../lib/marketFile.ts'
import { PERIODS, periodStart, returnSince } from '../lib/performance.ts'
import { yearRange } from '../lib/prices.ts'
import { useQuotes, type Quote } from '../lib/quotes.ts'
import { FIELDS, type FieldId } from '../lib/screener.ts'
import { USES_FINMIND } from '../lib/source.ts'
import { useStore } from '../lib/storage.ts'
import { useLoaded } from '../lib/useLoaded.ts'
import { useSeries } from '../lib/useSeries.ts'
import { activeList, showList, watchlists, type WatchMarket } from '../lib/watchlists.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { StockLink } from './QuoteTable.tsx'

const MARKETS: { value: WatchMarket; label: string }[] = [
  { value: 'tw', label: '台股' },
  { value: 'us', label: '美股' },
]

/** 和股利行事曆相同的範圍，才能共用已經載入的股價 */
const MONTHS = 16

/** 表格的一欄。value 用來排序，沒有數值的排最後 */
interface Column {
  id: string
  label: string
  value: (code: string) => number | null
  cell?: (code: string) => ReactNode
}

const Growth = ({ value }: { value: number | null }) => (
  <span className={directionOf(value)}>{formatGrowth(value)}</span>
)

interface Props {
  market: WatchMarket
  directory: Directory
}

/** 自選股的完整表格，左側清單放不下的數字都在這裡 */
export function WatchlistPage({ market, directory }: Props) {
  const all = useStore(watchlists)
  const list = activeList(all, market)
  const quotes = useQuotes(list.codes)
  useUsNames(list.codes, directory)
  const date = [...quotes.values()].reduce((newest, quote) => (quote && quote.date > newest ? quote.date : newest), '')

  return (
    <main className="stage">
      <div className="quote">
        <h1>我的自選股</h1>
        {date && (
          <span className="muted">
            {market === 'us' && '美東 '}
            {date} 收盤
          </span>
        )}
        <div className="actions">
          <a className="button" href="#">
            ← 市場總覽
          </a>
        </div>
      </div>
      <div className="view">
        <div className="window">
          <div className="window-head">
            {USES_FINMIND && (
              <ChoiceButtons
                label="市場"
                options={MARKETS}
                value={market}
                // 用取代的方式換網址，按上一頁才會直接回到首頁
                onChange={(value) => location.replace(value === 'us' ? '#/watchlist/us' : '#/watchlist')}
              />
            )}
            {all[market].length > 1 && (
              <select
                aria-label="自選股清單"
                value={list.id}
                onChange={(event) => showList(market, event.target.value)}
              >
                {all[market].map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </div>
          {list.codes.length === 0 ? (
            <p className="muted">這個清單還沒有股票。打開一檔股票，按星星就會加入。</p>
          ) : market === 'us' ? (
            <UsTable codes={list.codes} quotes={quotes} directory={directory} />
          ) : (
            <TwTable codes={list.codes} quotes={quotes} directory={directory} />
          )}
        </div>
      </div>
    </main>
  )
}

interface TableProps {
  codes: string[]
  quotes: Map<string, Quote | null>
  directory: Directory
}

const quoteColumns = (quotes: TableProps['quotes']): Column[] => [
  {
    id: 'close',
    label: '收盤',
    value: (code) => quotes.get(code)?.close ?? null,
    cell: (code) => (quotes.has(code) ? formatPrice(quotes.get(code)?.close) : '…'),
  },
  {
    id: 'change',
    label: '漲跌幅',
    value: (code) => quotes.get(code)?.percent ?? null,
  },
]

function TwTable({ codes, quotes, directory }: TableProps) {
  const { data: screener } = useLoaded(loadScreenerFile)
  const { data: market } = useLoaded(loadMarketFile)
  const today = todayInTaipei()
  const columns = useMemo((): Column[] => {
    const fieldOf = (code: string, id: FieldId) =>
      screener?.rows[code]?.[FIELDS.findIndex((field) => field.id === id)] ?? null
    return [
      ...quoteColumns(quotes),
      ...FIELDS.map(({ id, label }): Column => {
        const value = (code: string) => fieldOf(code, id)
        if (id === 'growth') return { id, label, value }
        return {
          id,
          label,
          value,
          cell: (code) => {
            const number = value(code)
            return number !== null && id === 'yield' ? formatPercent(number) : formatPrice(number)
          },
        }
      }),
    ]
  }, [quotes, screener])
  const nextOf = (code: string) => {
    const next = market?.upcoming.find((item) => item.code === code && item.date >= today)
    return next ? `${next.date.slice(5).replace('-', '/')} 除${next.kind}` : '—'
  }
  return (
    <>
      <SortableTable
        codes={codes}
        columns={columns}
        directory={directory}
        extra={{ label: '即將除權息', cell: nextOf }}
      />
      <p className="muted note">
        按欄位名稱可以排序，再按一次換方向，第三次回到自訂順序。
        {screener &&
          `本益比、股價淨值比和殖利率是 ${screener.date} 的資料，月營收是 ${formatMonth(screener.month)}，EPS 是 ${screener.quarter.replace('Q', ' 年第 ')} 季為止的累計。`}
        ETF 沒有公司的財務數字。
      </p>
    </>
  )
}

function UsTable({ codes, quotes, directory }: TableProps) {
  const { data, errors, retry } = useSeries(codes, MONTHS)
  const columns = useMemo(
    (): Column[] => [
      ...quoteColumns(quotes),
      ...PERIODS.map(({ id, label }): Column => ({
        id,
        label: `近 ${label}`,
        value: (code) => {
          const prices = data.get(code)?.prices ?? []
          const latest = prices.at(-1)
          return latest ? returnSince(prices, periodStart(latest.date, id), false) : null
        },
      })),
      {
        id: 'high',
        label: '距 1 年最高',
        value: (code) => {
          const prices = data.get(code)?.prices ?? []
          return prices.length > 0 ? (prices.at(-1)!.close / yearRange(prices).highest.high - 1) * 100 : null
        },
      },
    ],
    [quotes, data],
  )
  return (
    <>
      <SortableTable
        codes={codes}
        columns={columns}
        directory={directory}
      />
      {errors.size > 0 && (
        <p className="notice" role="status">
          {errors.size} 檔的股價沒有載入。{[...errors.values()][0]}
          <button type="button" onClick={retry}>
            重新載入
          </button>
        </p>
      )}
      <p className="muted note">
        按欄位名稱可以排序，再按一次換方向，第三次回到自訂順序。漲跌只看股價，不含配息，以美元計算。美股的本益比和財報沒有可用的來源。
      </p>
    </>
  )
}

/** 第一次按由大到小，第二次由小到大，第三次回到自訂順序 */
function SortableTable({ codes, columns, directory, extra }: {
  codes: string[]
  columns: Column[]
  directory: Directory
  /** 不能排序的最後一欄 */
  extra?: { label: string; cell: (code: string) => string }
}) {
  const [sort, setSort] = useState<{ id: string; descending: boolean } | null>(null)
  const column = columns.find(({ id }) => id === sort?.id)
  const shown = column
    ? codes.toSorted((a, b) => {
        const [first, second] = [column.value(a), column.value(b)]
        if (first === null || second === null) return (first === null ? 1 : 0) - (second === null ? 1 : 0)
        return sort!.descending ? second - first : first - second
      })
    : codes
  const next = (id: string) =>
    sort?.id !== id ? { id, descending: true } : sort.descending ? { id, descending: false } : null

  return (
    <DataTable
      flow
      headings={[
        '股票',
        ...columns.map(({ id, label }) => (
          <button
            type="button"
            className="sort"
            aria-label={`依${label}排序`}
            onClick={() => setSort(next(id))}
          >
            {label}
            <span aria-hidden="true">{id === sort?.id ? (sort.descending ? ' ↓' : ' ↑') : ''}</span>
          </button>
        )),
        ...(extra ? [extra.label] : []),
      ]}
      rows={shown.map((code) => ({
        key: code,
        cells: [
          <StockLink stock={stockOf(directory, code)} />,
          ...columns.map(({ value, cell }) => (cell ? cell(code) : <Growth value={value(code)} />)),
          ...(extra ? [extra.cell(code)] : []),
        ],
      }))}
    />
  )
}
