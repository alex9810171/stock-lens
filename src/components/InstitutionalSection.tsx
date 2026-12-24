import { useState } from 'react'
import { DOWN, UP } from '../lib/colors.ts'
import { todayInTaipei } from '../lib/dates.ts'
import { directionOf, formatAxisLots, formatNetLots } from '../lib/format.ts'
import { HISTORY_MONTHS } from '../lib/history.ts'
import {
  INVESTORS,
  netSince,
  recentPeriods,
  type InstitutionalDay,
  type Investor,
} from '../lib/institutional.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'
import { Stats } from './Stats.tsx'

const MONTHS = HISTORY_MONTHS.institutional

export function InstitutionalSection({ source }: { source: StockSource<InstitutionalDay[]> }) {
  return (
    <LoadedData
      source={source}
      name="三大法人買賣超"
      emptyText={`最近 ${MONTHS} 個月沒有三大法人的買賣資料。`}
    >
      {(days) => <Details days={days} />}
    </LoadedData>
  )
}

/** 表格用，單位寫在下方的說明 */
function NetLots({ shares }: { shares: number }) {
  return <span className={directionOf(Math.round(shares / 1000))}>{formatNetLots(shares)}</span>
}

function Details({ days }: { days: InstitutionalDay[] }) {
  const [investor, setInvestor] = useState<Investor>('total')
  const [selected, setSelected] = useState<number | null>(null)

  const latest = days.at(-1)!
  const shown = (selected === null ? undefined : days[selected]) ?? latest
  const periods = recentPeriods(todayInTaipei())
  const investorLabel = INVESTORS.find(({ key }) => key === investor)!.label

  return (
    <SectionFrame
      label="三大法人買賣超"
      lead={
        <>
          <h2>三大法人買賣超</h2>
          <p className="headline">
            <strong className={directionOf(Math.round(latest.total / 1000))}>
              {formatNetLots(latest.total)} 張
            </strong>
            <span className="muted">{latest.date} 合計</span>
          </p>
        </>
      }
      chart={
        <>
          <ChoiceButtons
            label="圖表顯示的法人"
            options={INVESTORS.map(({ key, label }) => ({ value: key, label }))}
            value={investor}
            onChange={setInvestor}
          />
          <Readout
            items={[
              { label: '日期', value: shown.date },
              ...INVESTORS.map(({ key, label }) => ({
                label,
                value: `${formatNetLots(shown[key])} 張`,
              })),
            ]}
          />
          <MiniChart
            kind="bars"
            label={`最近 ${MONTHS} 個月每日買賣超，數值可切換到表格查看`}
            points={days.map((day, index) => {
              const month = day.date.slice(5, 7)
              const newMonth = index > 0 && month !== days[index - 1]!.date.slice(5, 7)
              return {
                key: day.date,
                value: day[investor] / 1000,
                color: day[investor] < 0 ? DOWN : UP,
                tick: newMonth ? `${Number(month)} 月` : undefined,
              }
            })}
            formatAxis={formatAxisLots}
            selected={selected}
            onSelect={setSelected}
          />
          <Stats
            items={periods.map(({ label, start }) => {
              const shares = netSince(days, investor, start)
              return {
                label: `${investorLabel}${label}`,
                value: `${formatNetLots(shares)} 張`,
                tone: directionOf(Math.round(shares / 1000)),
              }
            })}
          />
        </>
      }
      table={
        <DataTable
          headings={['期間或日期', ...INVESTORS.map(({ label }) => label)]}
          rows={[
            ...periods.map(({ label, start }) => ({
              key: label,
              cells: [
                label,
                ...INVESTORS.map(({ key }) => <NetLots shares={netSince(days, key, start)} />),
              ],
            })),
            ...days.toReversed().map((day) => ({
              key: day.date,
              cells: [day.date, ...INVESTORS.map(({ key }) => <NetLots shares={day[key]} />)],
            })),
          ]}
        />
      }
      note="單位為張，正數是買超，負數是賣超。外資包含外資自營商。沒有出現的日期，通常是當天三大法人沒有買賣。"
    />
  )
}
