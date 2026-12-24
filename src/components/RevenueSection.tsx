import { useState } from 'react'
import { fetchMonthlyRevenue } from '../lib/finmind.ts'
import { directionOf, formatGrowth, formatMoney, formatMonth } from '../lib/format.ts'
import { growthRate, lastYear, type MonthlyRevenue } from '../lib/fundamentals.ts'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'

const CHART_MONTHS = 36
const TABLE_MONTHS = 12
// 多抓一年才能計算年增率，再加 2 個月是因為營收隔月才公布
const HISTORY_MONTHS = CHART_MONTHS + 12 + 2

export function RevenueSection({ code }: { code: string }) {
  return (
    <section className="panel" aria-label="月營收">
      <h2>月營收</h2>
      <LoadedData
        fetcher={fetchMonthlyRevenue}
        code={code}
        months={HISTORY_MONTHS}
        name="月營收"
        emptyText="沒有月營收資料。ETF 等商品沒有這項資料。"
      >
        {(rows) => <Details rows={rows} />}
      </LoadedData>
    </section>
  )
}

function Details({ rows }: { rows: MonthlyRevenue[] }) {
  const [selected, setSelected] = useState<number | null>(null)

  const revenueByMonth = new Map(rows.map((row) => [row.month, row.revenue]))
  const months = rows.slice(-CHART_MONTHS).map((row) => {
    const previous = revenueByMonth.get(lastYear(row.month))
    return { ...row, previous, growth: growthRate(row.revenue, previous) }
  })
  const latest = months.at(-1)!
  const shown = (selected === null ? undefined : months[selected]) ?? latest

  return (
    <>
      <p className="headline">
        <strong>{formatMoney(latest.revenue)}</strong>
        {latest.growth !== null && (
          <span className={directionOf(latest.growth)}>年增 {formatGrowth(latest.growth)}</span>
        )}
        <span className="muted">{formatMonth(latest.month)}</span>
      </p>
      <Readout
        items={[
          { label: '月份', value: shown.month },
          { label: '營收', value: formatMoney(shown.revenue) },
          {
            label: '去年同月',
            value: shown.previous === undefined ? '—' : formatMoney(shown.previous),
          },
          { label: '年增率', value: formatGrowth(shown.growth) },
        ]}
      />
      <MiniChart
        kind="bars"
        label={`最近 ${months.length} 個月的營收，最近 ${TABLE_MONTHS} 個月的數值列在下方表格`}
        points={months.map(({ month, revenue }) => ({
          key: month,
          value: revenue,
          tick: month.endsWith('-01') ? `${month.slice(0, 4)} 年` : undefined,
        }))}
        formatAxis={formatMoney}
        selected={selected}
        onSelect={setSelected}
      />
      <p className="muted note">單位為新台幣。年增率是和去年同月相比，去年同月不是正數時不計算。</p>
      <DataTable
        summary={`最近 ${TABLE_MONTHS} 個月的數值`}
        headings={['月份', '營收', '年增率']}
        rows={months
          .slice(-TABLE_MONTHS)
          .reverse()
          .map(({ month, revenue, growth }) => ({
            key: month,
            cells: [
              month,
              formatMoney(revenue),
              <span className={directionOf(growth)}>{formatGrowth(growth)}</span>,
            ],
          }))}
      />
    </>
  )
}
