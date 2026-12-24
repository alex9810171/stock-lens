import { useState } from 'react'
import { fetchQuarterlyEps } from '../lib/finmind.ts'
import {
  directionOf,
  formatAxisNumber,
  formatGrowth,
  formatPrice,
  formatQuarter,
} from '../lib/format.ts'
import { growthRate, lastYear, trailingEps, type QuarterlyEps } from '../lib/fundamentals.ts'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'

const CHART_QUARTERS = 12
// 多抓一年才能計算年增率，再加 8 個月是因為財報晚公布，而且最早一季可能不採用
const HISTORY_MONTHS = CHART_QUARTERS * 3 + 12 + 8

export function EpsSection({ code }: { code: string }) {
  return (
    <section className="panel" aria-label="每股盈餘">
      <h2>每股盈餘（EPS）</h2>
      <LoadedData
        fetcher={fetchQuarterlyEps}
        code={code}
        months={HISTORY_MONTHS}
        name="EPS"
        emptyText="沒有單季 EPS 資料。ETF 等商品沒有這項資料。"
      >
        {(rows) => <Details rows={rows} />}
      </LoadedData>
    </section>
  )
}

const formatEps = (value: number | null) => (value === null ? '—' : `${formatPrice(value)} 元`)

function Details({ rows }: { rows: QuarterlyEps[] }) {
  const [selected, setSelected] = useState<number | null>(null)

  const epsByDate = new Map(rows.map((row) => [row.date, row.eps]))
  const quarters = rows
    .map((row, index) => ({
      ...row,
      growth: growthRate(row.eps, epsByDate.get(lastYear(row.date))),
      trailing: trailingEps(rows, index),
    }))
    .slice(-CHART_QUARTERS)
  const latest = quarters.at(-1)!
  const shown = (selected === null ? undefined : quarters[selected]) ?? latest

  return (
    <>
      <p className="headline">
        <strong>{formatEps(latest.eps)}</strong>
        {latest.growth !== null && (
          <span className={directionOf(latest.growth)}>年增 {formatGrowth(latest.growth)}</span>
        )}
        <span className="muted">{formatQuarter(latest.date)} 單季</span>
      </p>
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
        label={`最近 ${quarters.length} 季的單季 EPS，數值列在下方表格`}
        points={quarters.map(({ date, eps }) => ({
          key: date,
          value: eps,
          tick: date.slice(5, 7) === '03' ? `${date.slice(0, 4)} Q1` : undefined,
        }))}
        formatAxis={formatAxisNumber}
        selected={selected}
        onSelect={setSelected}
      />
      <p className="muted note">
        第四季沒有單季財報，數值由全年推算。去年同季不是正數時，不計算年增率。
      </p>
      <DataTable
        summary={`最近 ${quarters.length} 季的數值`}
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
    </>
  )
}
