import { useMemo, useState } from 'react'
import { periodLabel } from '../lib/dates.ts'
import { formatAxisNumber, formatPercent, formatPrice } from '../lib/format.ts'
import { summarize, type Valuation } from '../lib/fundamentals.ts'
import { HISTORY_MONTHS } from '../lib/history.ts'
import type { DailyPrice } from '../lib/prices.ts'
import type { Stock } from '../lib/stocks.ts'
import type { StockSource } from '../lib/useStockData.ts'
import { buildBand, type ValuationBand } from '../lib/valuationBand.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { LineChart, type LineSeries } from './LineChart.tsx'
import { LoadedData } from './LoadedData.tsx'
import { MiniChart } from './MiniChart.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'
import { Stats } from './Stats.tsx'

const TABLE_DAYS = 60

interface Props {
  stock: Stock
  source: StockSource<Valuation[]>
  prices: StockSource<DailyPrice[]>
}

export function ValuationSection({ stock, source, prices: { state } }: Props) {
  const prices = state.status === 'ready' ? state.data : NO_PRICES
  return (
    <LoadedData
      source={source}
      name="本益比"
      emptyText="沒有本益比資料。ETF 等商品沒有這項資料。"
    >
      {(rows) => <Details isUs={stock.market === 'us'} rows={rows} prices={prices} />}
    </LoadedData>
  )
}

const NO_PRICES: DailyPrice[] = []
const KINDS = [
  { value: 'line' as const, label: '本益比' },
  { value: 'band' as const, label: '河流圖' },
]

const formatRatio = (value: number | null) => (value === null ? '—' : `${formatPrice(value)} 倍`)

/** 每年一月和七月的第一筆標示日期 */
function tickOf(rows: Valuation[], index: number) {
  const month = rows[index]!.date.slice(0, 7)
  if (index === 0 || month === rows[index - 1]!.date.slice(0, 7)) return undefined
  if (month.endsWith('-01')) return `${month.slice(0, 4)} 年`
  return month.endsWith('-07') ? '7 月' : undefined
}

function Details({ isUs, rows, prices }: { isUs: boolean; rows: Valuation[]; prices: DailyPrice[] }) {
  const [selected, setSelected] = useState<number | null>(null)
  const [kind, setKind] = useState<'line' | 'band'>('line')
  const band = useMemo(() => buildBand(rows, prices), [rows, prices])
  const latest = rows.at(-1)!
  const shown = (selected === null ? undefined : rows[selected]) ?? latest
  const range = summarize(rows.map((row) => row.per))
  const period = periodLabel(rows[0]!.date, latest.date, HISTORY_MONTHS.valuations)

  const showBand = kind === 'band' && band !== null

  return (
    <SectionFrame
      label="本益比"
      tools={
        band && (
          <ChoiceButtons
            label="圖表種類"
            options={KINDS}
            value={kind}
            onChange={(value) => {
              setSelected(null)
              setKind(value)
            }}
          />
        )
      }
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
      chart={showBand ? (
        <BandChart band={band} selected={selected} onSelect={setSelected} />
      ) : (
        <>
          <Readout
            items={[
              { label: '日期', value: shown.date },
              { label: '本益比', value: formatRatio(shown.per) },
              ...(isUs ? [] : [{ label: '股價淨值比', value: formatRatio(shown.pbr) }]),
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
      )}
      table={() => (
        <DataTable
          headings={['日期', '本益比', ...(isUs ? [] : ['股價淨值比']), '殖利率']}
          rows={rows
            .slice(-TABLE_DAYS)
            .reverse()
            .map((row) => ({
              key: row.date,
              cells: [
                row.date,
                formatPrice(row.per),
                ...(isUs ? [] : [formatPrice(row.pbr)]),
                formatPercent(row.dividendYield),
              ],
            }))}
        />
      )}
      note={
        showBand
          ? `五條線是${period}從低到高的本益比，乘上當時的近四季每股盈餘。股價沒有還原，除權息時會跳空。河流圖只說明過去的位置，不代表合理價。`
          : `虧損的公司沒有本益比，圖上會留白。${isUs ? '本益比是當天股價除以當時已經公布的近四季調整後 EPS，和其他網站用財報 EPS 計算的可能不同。' : ''}`
      }
    />
  )
}

function BandChart({ band, selected, onSelect }: {
  band: ValuationBand
  selected: number | null
  onSelect: (index: number | null) => void
}) {
  const { dates, closes, bands } = band
  const series = useMemo(
    (): LineSeries[] => [
      // 由低到高，同一個色系由淺到深
      ...bands.map(({ per, values }, index) => ({
        key: `band-${index}`,
        name: `${per.toFixed(1)} 倍`,
        color: `var(--band-${index + 1})`,
        values,
        thin: true,
      })),
      { key: 'close', name: '收盤價', color: 'var(--series-2)', values: closes },
    ],
    [bands, closes],
  )
  const index = selected !== null && selected < dates.length ? selected : dates.length - 1
  return (
    <>
      <Readout
        items={[
          { value: dates[index]! },
          { label: '收盤價', value: formatPrice(closes[index]), color: 'var(--series-2)' },
          ...bands.map(({ per, values }, order) => ({
            label: `${per.toFixed(1)} 倍`,
            value: formatPrice(values[index]),
            color: `var(--band-${order + 1})`,
          })),
        ]}
      />
      <LineChart
        label="本益比河流圖：收盤價和五個本益比對應的股價"
        dates={dates}
        series={series}
        formatAxis={formatAxisNumber}
        selected={selected}
        onSelect={onSelect}
        showNames
      />
    </>
  )
}
