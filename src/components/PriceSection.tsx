import { useMemo, useState } from 'react'
import { monthsBefore, periodLabel } from '../lib/dates.ts'
import {
  directionOf,
  formatChange,
  formatLots,
  formatPercent,
  formatPrice,
} from '../lib/format.ts'
import { trailingEps } from '../lib/fundamentals.ts'
import { HISTORY_MONTHS } from '../lib/history.ts'
import { changePercent, movingAverage, yearRange, type DailyPrice } from '../lib/prices.ts'
import type { Stock } from '../lib/stocks.ts'
import { describe, type StockSources } from '../lib/useStock.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { PriceChart } from './PriceChart.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'
import { Stats } from './Stats.tsx'

const AVERAGES = [
  { period: 5, color: '#d98e00' },
  { period: 20, color: '#257de0' },
  { period: 60, color: '#8f2d86' },
]

const RANGES = [
  { label: '3 個月', value: 3 },
  { label: '6 個月', value: 6 },
  { label: '1 年', value: 12 },
  { label: '3 年', value: 36 },
  { label: '10 年', value: 120 },
  { label: '全部', value: HISTORY_MONTHS.prices },
]

const TABLE_DAYS = 60

interface Props {
  stock: Stock
  sources: StockSources
  /** 走勢圖顯示最近幾個月 */
  months: number
  onMonthsChange: (months: number) => void
}

export function PriceSection(props: Props) {
  return (
    <LoadedData
      source={props.sources.prices}
      name="股價"
      emptyText="這檔股票沒有可用的股價資料。"
    >
      {(prices) => <Details {...props} prices={prices} />}
    </LoadedData>
  )
}

function Details({ stock, sources, months, onMonthsChange, prices }: Props & { prices: DailyPrice[] }) {
  const [hovered, setHovered] = useState<number | null>(null)

  const averages = useMemo(() => {
    const closes = prices.map((price) => price.close)
    return AVERAGES.map((line) => ({ ...line, values: movingAverage(closes, line.period) }))
  }, [prices])

  const latest = prices.at(-1)!
  const index = hovered !== null && prices[hovered] ? hovered : prices.length - 1
  const shown = prices[index]!
  const { highest, lowest } = yearRange(prices)
  const year = periodLabel(prices[0]!.date, latest.date, 12)

  const rangeStart = monthsBefore(latest.date, months)
  const firstVisible = prices.findIndex((price) => price.date >= rangeStart)

  return (
    <SectionFrame
      label="股價走勢"
      lead={
        <ChoiceButtons
          label="顯示範圍"
          options={RANGES}
          value={months}
          onChange={onMonthsChange}
        />
      }
      chart={
        <>
          <Readout
            items={[
              { label: '日期', value: shown.date },
              { label: '開', value: formatPrice(shown.open) },
              { label: '高', value: formatPrice(shown.high) },
              { label: '低', value: formatPrice(shown.low) },
              { label: '收', value: formatPrice(shown.close) },
              { label: '量', value: formatLots(shown.volume) },
              ...averages.map(({ period, color, values }) => ({
                label: `${period} 日均線`,
                value: formatPrice(values[index]),
                color,
              })),
            ]}
          />
          <PriceChart
            label={`${stock.name}（${stock.code}）日 K 線、均線與成交量，數值可切換到表格查看`}
            prices={prices}
            averages={averages}
            firstVisible={firstVisible}
            onHover={setHovered}
          />
          <Stats
            items={[
              { label: `${year}最高`, value: formatPrice(highest.high) },
              { label: `${year}最低`, value: formatPrice(lowest.low) },
              {
                label: '本益比',
                value: describe(sources.valuations, (_, { per }) => formatPrice(per)),
              },
              {
                label: '股價淨值比',
                value: describe(sources.valuations, (_, { pbr }) => formatPrice(pbr)),
              },
              {
                label: '殖利率',
                value: describe(sources.valuations, (_, row) => formatPercent(row.dividendYield)),
              },
              {
                label: '近四季 EPS',
                value: describe(sources.eps, (rows) =>
                  formatPrice(trailingEps(rows, rows.length - 1)),
                ),
              },
            ]}
          />
        </>
      }
      table={
        <DataTable
          headings={['日期', '開盤', '最高', '最低', '收盤', '漲跌', '成交量']}
          rows={prices
            .slice(-TABLE_DAYS)
            .reverse()
            .map((price) => ({
              key: price.date,
              cells: [
                price.date,
                formatPrice(price.open),
                formatPrice(price.high),
                formatPrice(price.low),
                formatPrice(price.close),
                <span className={directionOf(price.change)}>
                  {price.change === null ? '—' : formatChange(price.change, changePercent(price))}
                </span>,
                formatLots(price.volume),
              ],
            }))}
        />
      }
      note="空心紅 K 為收漲，實心綠 K 為收跌（與當日開盤相比）。股價未還原，除權息或分割時會跳空。"
    />
  )
}
