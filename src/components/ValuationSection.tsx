import { useState } from 'react'
import { periodLabel } from '../lib/dates.ts'
import { formatAxisNumber, formatPercent, formatPrice } from '../lib/format.ts'
import { summarize, type Valuation } from '../lib/fundamentals.ts'
import { HISTORY_MONTHS } from '../lib/history.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'
import { Stats } from './Stats.tsx'

const TABLE_DAYS = 60

export function ValuationSection({ source }: { source: StockSource<Valuation[]> }) {
  return (
    <LoadedData
      source={source}
      name="本益比"
      emptyText="沒有本益比資料。ETF 等商品沒有這項資料。"
    >
      {(rows) => <Details rows={rows} />}
    </LoadedData>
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
  const period = periodLabel(rows[0]!.date, latest.date, HISTORY_MONTHS.valuations)

  return (
    <SectionFrame
      label="本益比"
      lead={
        <>
          <h2>本益比</h2>
          <p className="headline">
            <strong>{latest.per === null ? '目前沒有本益比' : formatRatio(latest.per)}</strong>
            <span className="muted">
              {latest.date}
              {latest.per === null && '，通常是近四季合計虧損'}
            </span>
          </p>
        </>
      }
      chart={
        <>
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
                label={`${period}的本益比走勢，最低 ${formatPrice(range.min)}，最高 ${formatPrice(range.max)}`}
                points={rows.map((row, index) => ({
                  key: row.date,
                  value: row.per,
                  tick: tickOf(rows, index),
                }))}
                formatAxis={formatAxisNumber}
                selected={selected}
                onSelect={setSelected}
              />
              <Stats
                items={[
                  { label: `${period}最低`, value: formatPrice(range.min) },
                  { label: `${period}中位數`, value: formatPrice(range.median) },
                  { label: `${period}最高`, value: formatPrice(range.max) },
                ]}
              />
            </>
          ) : (
            <p className="message">{period}都沒有本益比。</p>
          )}
        </>
      }
      table={
        <DataTable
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
      }
      note="虧損的公司沒有本益比，圖上會留白。"
    />
  )
}
