import { useState } from 'react'
import { directionOf, formatGrowth, formatMoney, formatMonth } from '../lib/format.ts'
import { withRevenueGrowth, type MonthlyRevenue } from '../lib/fundamentals.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'

const MONTHS = 36

export function RevenueSection({ source }: { source: StockSource<MonthlyRevenue[]> }) {
  return (
    <LoadedData
      source={source}
      name="月營收"
      emptyText="沒有月營收資料。ETF 等商品沒有這項資料。"
    >
      {(rows) => <Details rows={rows} />}
    </LoadedData>
  )
}

const formatPrevious = (value: number | undefined) =>
  value === undefined ? '—' : formatMoney(value)

function Details({ rows }: { rows: MonthlyRevenue[] }) {
  const [selected, setSelected] = useState<number | null>(null)

  const months = withRevenueGrowth(rows).slice(-MONTHS)
  const latest = months.at(-1)!
  const shown = (selected === null ? undefined : months[selected]) ?? latest

  return (
    <SectionFrame
      label="月營收"
      lead={
        <>
          <h2>月營收</h2>
          <p className="headline">
            <strong>{formatMoney(latest.revenue)}</strong>
            {latest.growth !== null && (
              <span className={directionOf(latest.growth)}>年增 {formatGrowth(latest.growth)}</span>
            )}
            <span className="muted">{formatMonth(latest.month)}</span>
          </p>
        </>
      }
      chart={
        <>
          <Readout
            items={[
              { label: '月份', value: shown.month },
              { label: '營收', value: formatMoney(shown.revenue) },
              { label: '去年同月', value: formatPrevious(shown.previous) },
              { label: '年增率', value: formatGrowth(shown.growth) },
            ]}
          />
          <MiniChart
            kind="bars"
            label={`最近 ${months.length} 個月的營收，數值可切換到表格查看`}
            points={months.map(({ month, revenue }) => ({
              key: month,
              value: revenue,
              tick: month.endsWith('-01') ? `${month.slice(0, 4)} 年` : undefined,
            }))}
            formatAxis={formatMoney}
            selected={selected}
            onSelect={setSelected}
          />
        </>
      }
      table={() => (
        <DataTable
          headings={['月份', '營收', '去年同月', '年增率']}
          rows={months.toReversed().map(({ month, revenue, previous, growth }) => ({
            key: month,
            cells: [
              month,
              formatMoney(revenue),
              formatPrevious(previous),
              <span className={directionOf(growth)}>{formatGrowth(growth)}</span>,
            ],
          }))}
        />
      )}
      note="單位為新台幣。去年同月優先採用證交所公告，公司重編過時會和當時公布的不同。去年同月不是正數時不計算年增率。"
    />
  )
}
