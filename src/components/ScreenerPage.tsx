import { useEffect, useMemo, useState } from 'react'
import { createCache } from '../lib/cache.ts'
import type { Directory } from '../lib/directory.ts'
import { directionOf, formatGrowth, formatMonth, formatPercent, formatPrice } from '../lib/format.ts'
import { useQuotes } from '../lib/quotes.ts'
import { routeTo } from '../lib/route.ts'
import {
  FIELDS,
  NO_FILTERS,
  screen,
  sortBy,
  toScreened,
  type FieldId,
  type Filters,
} from '../lib/screener.ts'
import type { ScreenerFile } from '../lib/siteFiles.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'

const cached = createCache<ScreenerFile>()
const loadScreener = () =>
  cached('screener', async () => {
    const response = await fetch(`${import.meta.env.BASE_URL}data/screener.json`)
    if (!response.ok || !response.headers.get('Content-Type')?.includes('json')) {
      throw new Error('還沒有選股用的資料，請稍後再試。')
    }
    return response.json()
  })

const MARKETS = [
  { value: 'all' as const, label: '全部' },
  { value: 'twse' as const, label: '上市' },
  { value: 'tpex' as const, label: '上櫃' },
]

/** 一次顯示幾檔，太多時手機會變慢 */
const PAGE = 50

export function ScreenerPage({ directory }: { directory: Directory }) {
  const [file, setFile] = useState<ScreenerFile | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [filters, setFilters] = useState<Filters>(NO_FILTERS)
  const [sort, setSort] = useState<{ id: FieldId; descending: boolean }>({ id: 'yield', descending: true })
  const [limit, setLimit] = useState(PAGE)

  useEffect(() => {
    let current = true
    loadScreener()
      .then((loaded) => current && setFile(loaded))
      .catch((error: unknown) => current && setProblem(error instanceof Error ? error.message : '載入失敗。'))
    return () => {
      current = false
    }
  }, [])

  const stocks = useMemo(() => (file ? toScreened(file, directory.find) : []), [file, directory])
  const industries = useMemo(
    () => [...new Set(stocks.flatMap(({ stock }) => stock.industry ?? []))].sort((a, b) => a.localeCompare(b, 'zh-TW')),
    [stocks],
  )
  const matched = useMemo(
    () => sortBy(screen(stocks, filters), sort.id, sort.descending),
    [stocks, filters, sort],
  )
  const shown = matched.slice(0, limit)
  const quotes = useQuotes(shown.map(({ stock }) => stock.code))

  function change(changes: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...changes }))
    setLimit(PAGE)
  }
  const changeRange = (id: FieldId, side: 'min' | 'max', text: string) =>
    change({
      ranges: {
        ...filters.ranges,
        [id]: { ...filters.ranges[id], [side]: text === '' ? null : Number(text) },
      },
    })

  return (
    <main className="stage">
      <div className="quote">
        <h1>選股</h1>
        <span className="muted">上市和上櫃股票，不含 ETF</span>
        <div className="actions">
          <a className="button" href="#">
            ← 回到首頁
          </a>
        </div>
      </div>
      <div className="view">
        <div className="window">
          {problem && <p className="notice">{problem}</p>}
          <form className="screener" onSubmit={(event) => event.preventDefault()}>
            <ChoiceButtons
              label="市場"
              options={MARKETS}
              value={filters.market}
              onChange={(market) => change({ market })}
            />
            <select
              aria-label="產業"
              value={filters.industry}
              onChange={(event) => change({ industry: event.target.value })}
            >
              <option value="">全部產業</option>
              {industries.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
            {FIELDS.map(({ id, label, unit }) => (
              <fieldset key={id}>
                <legend>
                  {label}（{unit}）
                </legend>
                {(['min', 'max'] as const).map((side) => (
                  <input
                    key={side}
                    type="number"
                    step="any"
                    inputMode="decimal"
                    aria-label={`${label}${side === 'min' ? '最低' : '最高'}`}
                    placeholder={side === 'min' ? '最低' : '最高'}
                    value={filters.ranges[id][side] ?? ''}
                    onChange={(event) => changeRange(id, side, event.target.value)}
                  />
                ))}
              </fieldset>
            ))}
            <button type="button" className="link" onClick={() => change(NO_FILTERS)}>
              清除條件
            </button>
          </form>
          <p role="status">
            {file ? (
              <>
                符合條件：<b>{matched.length}</b> 檔
              </>
            ) : (
              !problem && '載入中…'
            )}
          </p>
          {shown.length > 0 && (
            <DataTable
              flow
              headings={[
                '股票',
                '產業',
                '收盤',
                '漲跌幅',
                ...FIELDS.map(({ id, label }) => (
                  <button
                    type="button"
                    className="sort"
                    aria-label={`依${label}排序`}
                    onClick={() =>
                      setSort({ id, descending: id === sort.id ? !sort.descending : id !== 'per' && id !== 'pbr' })
                    }
                  >
                    {label}
                    <span aria-hidden="true">{id === sort.id ? (sort.descending ? ' ↓' : ' ↑') : ''}</span>
                  </button>
                )),
              ]}
              rows={shown.map((item) => {
                const { stock } = item
                const quote = quotes.get(stock.code)
                return {
                  key: stock.code,
                  cells: [
                    <>
                      <a href={routeTo(stock.code)}>{stock.name}</a>{' '}
                      <span className="muted">{stock.code}</span>
                    </>,
                    stock.industry ?? '—',
                    formatPrice(quote?.close),
                    <span className={directionOf(quote?.percent ?? null)}>
                      {formatGrowth(quote?.percent ?? null)}
                    </span>,
                    formatPrice(item.per),
                    formatPrice(item.pbr),
                    item.yield === null ? '—' : formatPercent(item.yield),
                    <span className={directionOf(item.growth)}>{formatGrowth(item.growth)}</span>,
                    formatPrice(item.eps),
                  ],
                }
              })}
            />
          )}
          {matched.length > limit && (
            <button type="button" className="button more" onClick={() => setLimit(limit + PAGE)}>
              再顯示 {Math.min(PAGE, matched.length - limit)} 檔
            </button>
          )}
          {file && (
            <p className="muted note">
              本益比、股價淨值比和殖利率是 {file.date} 的資料，月營收是 {formatMonth(file.month)}
              ，EPS 是 {file.quarter.replace('Q', ' 年第 ')} 季為止的累計。
              沒有數值的股票（例如虧損沒有本益比）不會符合該項條件。只列出數字，不代表建議買賣。
            </p>
          )}
        </div>
      </div>
    </main>
  )
}
