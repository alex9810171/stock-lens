import { useState } from 'react'
import { DOWN, UP } from '../lib/colors.ts'
import { daysBefore, monthsBefore, todayInTaipei } from '../lib/dates.ts'
import { fetchInstitutional } from '../lib/finmind.ts'
import { directionOf, formatAxisLots, formatNetLots } from '../lib/format.ts'
import {
  INVESTORS,
  netSince,
  type InstitutionalDay,
  type Investor,
} from '../lib/institutional.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'

const MONTHS = 3
const TABLE_DAYS = 20

export function InstitutionalSection({ code }: { code: string }) {
  return (
    <section className="panel" aria-label="三大法人買賣超">
      <h2>三大法人買賣超</h2>
      <LoadedData
        fetcher={fetchInstitutional}
        code={code}
        months={MONTHS}
        name="三大法人買賣超"
        emptyText={`最近 ${MONTHS} 個月沒有三大法人的買賣資料。`}
      >
        {(days) => <Details days={days} />}
      </LoadedData>
    </section>
  )
}

/** 表格用，單位寫在圖表下方的說明 */
function NetLots({ shares }: { shares: number }) {
  return <span className={directionOf(Math.round(shares / 1000))}>{formatNetLots(shares)}</span>
}

function Details({ days }: { days: InstitutionalDay[] }) {
  const [investor, setInvestor] = useState<Investor>('total')
  const [selected, setSelected] = useState<number | null>(null)

  const latest = days.at(-1)!
  const shown = (selected === null ? undefined : days[selected]) ?? latest
  const today = todayInTaipei()
  const periods = [
    { label: '近 1 週', start: daysBefore(today, 6) },
    { label: '近 1 個月', start: monthsBefore(today, 1) },
    { label: `近 ${MONTHS} 個月`, start: monthsBefore(today, MONTHS) },
  ]

  return (
    <>
      <p className="headline">
        <strong className={directionOf(Math.round(latest.total / 1000))}>
          {formatNetLots(latest.total)} 張
        </strong>
        <span className="muted">{latest.date} 合計</span>
      </p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">法人</th>
              {periods.map(({ label }) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {INVESTORS.map(({ key, label }) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                {periods.map(({ label: period, start }) => (
                  <td key={period}>
                    <NetLots shares={netSince(days, key, start)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ChoiceButtons
        label="圖表顯示的法人"
        options={INVESTORS.map(({ key, label }) => ({ value: key, label }))}
        value={investor}
        onChange={setInvestor}
      />
      <Readout
        items={[
          { label: '日期', value: shown.date },
          ...INVESTORS.map(({ key, label }) => ({ label, value: `${formatNetLots(shown[key])} 張` })),
        ]}
      />
      <MiniChart
        kind="bars"
        label={`最近 ${MONTHS} 個月每日買賣超，最近 ${TABLE_DAYS} 筆的數值列在下方表格`}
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
      <p className="muted note">
        表格和圖表的單位都是張，正數是買超，負數是賣超。外資包含外資自營商。沒有出現的日期，通常是當天三大法人沒有買賣。
      </p>
      <DataTable
        summary={`最近 ${Math.min(TABLE_DAYS, days.length)} 筆的數值`}
        headings={['日期', ...INVESTORS.map(({ label }) => label)]}
        rows={days
          .slice(-TABLE_DAYS)
          .reverse()
          .map((day) => ({
            key: day.date,
            cells: [day.date, ...INVESTORS.map(({ key }) => <NetLots shares={day[key]} />)],
          }))}
      />
    </>
  )
}
