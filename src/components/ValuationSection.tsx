import { useState } from 'react'
import { fetchValuations } from '../lib/finmind.ts'
import { formatAxisNumber, formatPercent, formatPrice } from '../lib/format.ts'
import { summarize, type Valuation } from '../lib/fundamentals.ts'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'

const YEARS = 3
const TABLE_DAYS = 20

export function ValuationSection({ code }: { code: string }) {
  return (
    <section className="panel" aria-label="本益比">
      <h2>本益比</h2>
      <LoadedData
        fetcher={fetchValuations}
        code={code}
        months={YEARS * 12}
        name="本益比"
        emptyText="沒有本益比資料。ETF 等商品沒有這項資料。"
      >
        {(rows) => <Details rows={rows} />}
      </LoadedData>
    </section>
  )
}

const formatRatio = (value: number | null) => (value === null ? '—' : `${formatPrice(value)} 倍`)

/** 每年一月和七月的第一筆標示日期 */
function tickOf(rows: Valuation[], index: number) {
  const month = rows[index]!.date.slice(0, 7)
  if (index === 0 || month === rows[index - 1]!.date.slice(0, 7)) return undefined
  if (month.endsWith('-01')) return `${month.slice(0, 4)} 年`
  return month.endsWith('-07') ? '7 月' : undefined
}

function Details({ rows }: { rows: Valuation[] }) {
  const [selected, setSelected] = useState<number | null>(null)
  const latest = rows.at(-1)!
  const shown = (selected === null ? undefined : rows[selected]) ?? latest
  const range = summarize(rows.map((row) => row.per))

  return (
    <>
      <p className="headline">
        <strong>{latest.per === null ? '目前沒有本益比' : formatRatio(latest.per)}</strong>
        <span className="muted">
          {latest.date}
          {latest.per === null && '，通常是近四季合計虧損'}
        </span>
      </p>
      <Readout
        items={[
          { label: '日期', value: shown.date },
          { label: '本益比', value: formatRatio(shown.per) },
          { label: '股價淨值比', value: formatRatio(shown.pbr) },
          { label: '殖利率', value: formatPercent(shown.dividendYield) },
        ]}
      />
      {range ? (
        <>
          <MiniChart
            kind="line"
            label={`近 ${YEARS} 年本益比走勢，最低 ${formatPrice(range.min)}，最高 ${formatPrice(range.max)}`}
            points={rows.map((row, index) => ({
              key: row.date,
              value: row.per,
              tick: tickOf(rows, index),
            }))}
            formatAxis={formatAxisNumber}
            selected={selected}
            onSelect={setSelected}
          />
          <p className="muted note">
            近 {YEARS} 年最低 {formatPrice(range.min)}、中位數 {formatPrice(range.median)}、最高{' '}
            {formatPrice(range.max)} 倍。沒有本益比的期間會留白。
          </p>
        </>
      ) : (
        <p className="message">近 {YEARS} 年都沒有本益比。</p>
      )}
      <DataTable
        summary={`最近 ${TABLE_DAYS} 個交易日的數值`}
        headings={['日期', '本益比', '股價淨值比', '殖利率']}
        rows={rows
          .slice(-TABLE_DAYS)
          .reverse()
          .map((row) => ({
            key: row.date,
            cells: [
              row.date,
              formatPrice(row.per),
              formatPrice(row.pbr),
              formatPercent(row.dividendYield),
            ],
          }))}
      />
    </>
  )
}
