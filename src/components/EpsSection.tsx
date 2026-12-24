import { useState } from 'react'
import {
  directionOf,
  formatAxisNumber,
  formatGrowth,
  formatPrice,
  formatQuarter,
} from '../lib/format.ts'
import { withEpsGrowth, type QuarterlyEps } from '../lib/fundamentals.ts'
import { EPS_METHOD } from '../lib/source.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'

const QUARTERS = 12

export function EpsSection({ source }: { source: StockSource<QuarterlyEps[]> }) {
  return (
    <LoadedData
      source={source}
      name="EPS"
      emptyText="沒有單季 EPS 資料。ETF 等商品沒有這項資料，或是資料累積的時間還不夠。"
    >
      {(rows) => <Details rows={rows} />}
    </LoadedData>
  )
}

const formatEps = (value: number | null) => (value === null ? '—' : `${formatPrice(value)} 元`)

function Details({ rows }: { rows: QuarterlyEps[] }) {
  const [selected, setSelected] = useState<number | null>(null)

  const quarters = withEpsGrowth(rows).slice(-QUARTERS)
  const latest = quarters.at(-1)!
  const shown = (selected === null ? undefined : quarters[selected]) ?? latest

  return (
    <SectionFrame
      label="每股盈餘"
      lead={
        <>
          <h2>每股盈餘（EPS）</h2>
          <p className="headline">
            <strong>{formatEps(latest.eps)}</strong>
            {latest.growth !== null && (
              <span className={directionOf(latest.growth)}>年增 {formatGrowth(latest.growth)}</span>
            )}
            <span className="muted">{formatQuarter(latest.date)} 單季</span>
          </p>
        </>
      }
      chart={
        <>
          <Readout
            items={[
              { label: '季度', value: formatQuarter(shown.date) },
              { label: '單季', value: formatEps(shown.eps) },
              { label: '年增率', value: formatGrowth(shown.growth) },
              { label: '近四季合計', value: formatEps(shown.trailing) },
            ]}
          />
          <MiniChart
            kind="bars"
            label={`最近 ${quarters.length} 季的單季 EPS，數值可切換到表格查看`}
            points={quarters.map(({ date, eps }) => ({
              key: date,
              value: eps,
              tick: date.slice(5, 7) === '03' ? `${date.slice(0, 4)} Q1` : undefined,
            }))}
            formatAxis={formatAxisNumber}
            selected={selected}
            onSelect={setSelected}
          />
        </>
      }
      table={
        <DataTable
          headings={['季度', '單季 EPS', '年增率', '近四季合計']}
          rows={quarters.toReversed().map(({ date, eps, growth, trailing }) => ({
            key: date,
            cells: [
              formatQuarter(date),
              formatPrice(eps),
              <span className={directionOf(growth)}>{formatGrowth(growth)}</span>,
              formatPrice(trailing),
            ],
          }))}
        />
      }
      note={`${EPS_METHOD}。去年同季不是正數時，不計算年增率。`}
    />
  )
}
