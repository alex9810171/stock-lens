import { useState } from 'react'
import {
  directionOf,
  formatAxisNumber,
  formatGrowth,
  formatPrice,
  formatQuarter,
  formatYearToDate,
} from '../lib/format.ts'
import { withEpsGrowth, type QuarterlyEps } from '../lib/fundamentals.ts'
import { unitOf } from '../lib/markets.ts'
import { EPS_METHOD, US_EPS_METHOD } from '../lib/source.ts'
import type { Stock } from '../lib/stocks.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'

const QUARTERS = 12

interface Props {
  stock: Stock
  source: StockSource<QuarterlyEps[]>
}

export function EpsSection({ stock, source }: Props) {
  return (
    <LoadedData
      source={source}
      name="EPS"
      emptyText="沒有 EPS 資料。ETF 等商品沒有這項資料，或是資料累積的時間還不夠。"
    >
      {(rows) => <Details stock={stock} rows={rows} />}
    </LoadedData>
  )
}

function Details({ stock, rows }: { stock: Stock; rows: QuarterlyEps[] }) {
  const isUs = stock.market === 'us'
  const formatEps = (value: number | null | undefined) =>
    value == null ? '—' : `${formatPrice(value)} ${unitOf(stock.code)}`
  const [selected, setSelected] = useState<number | null>(null)

  const quarters = withEpsGrowth(rows).slice(-QUARTERS)
  const latest = quarters.at(-1)!
  const shown = (selected === null ? undefined : quarters[selected]) ?? latest
  // 有些季度算不出單季時，才需要另外列出累計
  const showCumulative = quarters.some(({ eps }) => eps === null)
  const hasSingle = quarters.some(({ eps }) => eps !== null)

  return (
    <SectionFrame
      label="每股盈餘"
      lead={
        <>
          <h2>每股盈餘（EPS）</h2>
          <p className="headline">
            <strong>{formatEps(latest.eps ?? latest.cumulative)}</strong>
            {latest.growth !== null && (
              <span className={directionOf(latest.growth)}>年增 {formatGrowth(latest.growth)}</span>
            )}
            <span className="muted">
              {latest.eps === null
                ? `${formatYearToDate(latest.date)}累計`
                : `${formatQuarter(latest.date)} 單季`}
            </span>
          </p>
        </>
      }
      chart={
        hasSingle ? (
          <>
            <Readout
              items={[
                { label: '季度', value: formatQuarter(shown.date) },
                { label: '單季', value: formatEps(shown.eps) },
                { label: '年增率', value: formatGrowth(shown.growth) },
                { label: '近四季合計', value: formatEps(shown.trailing) },
                ...(showCumulative
                  ? [{ label: '當年累計', value: formatEps(shown.cumulative) }]
                  : []),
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
        ) : (
          <p className="message">
            目前只有累計數字。單季 EPS 要用相鄰兩季的累計相減，等下一季財報公布後才算得出來。
          </p>
        )
      }
      table={() => (
        <DataTable
          headings={[
            '季度',
            '單季 EPS',
            '年增率',
            '近四季合計',
            ...(showCumulative ? ['當年累計'] : []),
          ]}
          rows={quarters.toReversed().map(({ date, eps, growth, trailing, cumulative }) => ({
            key: date,
            cells: [
              formatQuarter(date),
              formatPrice(eps),
              <span className={directionOf(growth)}>{formatGrowth(growth)}</span>,
              formatPrice(trailing),
              ...(showCumulative ? [formatPrice(cumulative)] : []),
            ],
          }))}
        />
      )}
      note={`${isUs ? US_EPS_METHOD : EPS_METHOD}。去年同季不是正數時，不計算年增率。${
        showCumulative ? '當年累計是從年初到該季的合計，不是單季。' : ''
      }`}
    />
  )
}
