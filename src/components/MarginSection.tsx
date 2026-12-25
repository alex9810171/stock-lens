import { useState } from 'react'
import { DOWN, UP } from '../lib/colors.ts'
import { directionOf, formatAmount, formatAxisCount, formatPercent, formatSignedAmount } from '../lib/format.ts'
import { shortRatio, type MarginDay } from '../lib/margin.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart, monthTick } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'

type Kind = 'margin' | 'short' | 'marginChange' | 'shortChange'

const KINDS: { value: Kind; label: string }[] = [
  { value: 'margin', label: '融資餘額' },
  { value: 'marginChange', label: '融資增減' },
  { value: 'short', label: '融券餘額' },
  { value: 'shortChange', label: '融券增減' },
]

export const MarginSection = ({ source }: { source: StockSource<MarginDay[]> }) => (
  <LoadedData source={source} name="融資融券" emptyText="這檔股票沒有融資融券資料，可能不能信用交易。">
    {(days) => <Details days={days} />}
  </LoadedData>
)

const formatRatio = (day: MarginDay) => {
  const value = shortRatio(day)
  return value === null ? '—' : formatPercent(value)
}

function Details({ days }: { days: MarginDay[] }) {
  const [kind, setKind] = useState<Kind>('margin')
  const [selected, setSelected] = useState<number | null>(null)
  const latest = days.at(-1)!
  const shown = (selected === null ? undefined : days[selected]) ?? latest
  const isChange = kind === 'marginChange' || kind === 'shortChange'
  const change = (value: number) => (
    <span className={directionOf(value)}>{formatSignedAmount(value)}</span>
  )
  return (
    <SectionFrame
      label="融資融券"
      lead={
        <>
          <h2>融資餘額</h2>
          <p className="headline">
            <strong>{formatAmount(latest.margin)} 張</strong>
            <span className={directionOf(latest.marginChange)}>
              {formatSignedAmount(latest.marginChange)} 張
            </span>
            <span className="muted">{latest.date}</span>
          </p>
        </>
      }
      chart={
        <>
          <ChoiceButtons label="圖表內容" options={KINDS} value={kind} onChange={setKind} />
          <Readout
            items={[
              { value: shown.date },
              { label: '融資', value: `${formatAmount(shown.margin)} 張` },
              { label: '增減', value: formatSignedAmount(shown.marginChange) },
              { label: '融券', value: `${formatAmount(shown.short)} 張` },
              { label: '增減', value: formatSignedAmount(shown.shortChange) },
              { label: '券資比', value: formatRatio(shown) },
            ]}
          />
          <MiniChart
            kind={isChange ? 'bars' : 'line'}
            label={`最近 ${days.length} 個交易日的${KINDS.find(({ value }) => value === kind)!.label}，數值可切換到表格查看`}
            points={days.map((day, index) => ({
              key: day.date,
              value: day[kind],
              ...(isChange && { color: day[kind] < 0 ? DOWN : UP }),
              tick: monthTick(days, index),
            }))}
            formatAxis={formatAxisCount}
            selected={selected}
            onSelect={setSelected}
          />
        </>
      }
      table={() => (
        <DataTable
          headings={['日期', '融資餘額', '融資增減', '融券餘額', '融券增減', '券資比']}
          rows={days.toReversed().map((day) => ({
            key: day.date,
            cells: [
              day.date,
              formatAmount(day.margin),
              change(day.marginChange),
              formatAmount(day.short),
              change(day.shortChange),
              formatRatio(day),
            ],
          }))}
        />
      )}
      note="單位為張。融資是借錢買股票，融券是借股票來賣。券資比是融券餘額除以融資餘額。"
    />
  )
}
