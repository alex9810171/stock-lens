import { useMemo, useState } from 'react'
import { monthsBefore } from '../lib/dates.ts'
import { fetchDailyPrices } from '../lib/finmind.ts'
import { directionOf, formatChange, formatLots, formatPrice } from '../lib/format.ts'
import { changePercent, movingAverage, type DailyPrice } from '../lib/prices.ts'
import type { Stock } from '../lib/stocks.ts'
import { useStockData } from '../lib/useStockData.ts'
import { PriceChart } from './PriceChart.tsx'
import { PriceTable } from './PriceTable.tsx'

const AVERAGES = [
  { period: 5, color: '#d98e00' },
  { period: 20, color: '#257de0' },
  { period: 60, color: '#8f2d86' },
]

const RANGES = [
  { label: '3 個月', months: 3 },
  { label: '6 個月', months: 6 },
  { label: '1 年', months: 12 },
  { label: '3 年', months: 36 },
]

// 多抓 4 個月，讓 3 年範圍的起點也有 60 日均線
const HISTORY_MONTHS = 36 + 4
const TABLE_DAYS = 20

interface Props {
  stock: Stock
  /** 走勢圖顯示最近幾個月 */
  months: number
  onMonthsChange: (months: number) => void
}

export function PriceSection(props: Props) {
  const { state, retry } = useStockData(fetchDailyPrices, props.stock.code, HISTORY_MONTHS)

  if (state.status === 'loading') {
    return (
      <p className="message" role="status">
        正在載入股價…
      </p>
    )
  }
  if (state.status === 'error') {
    return (
      <div className="message" role="alert">
        <p>{state.message}</p>
        <button type="button" onClick={retry}>
          重新載入
        </button>
      </div>
    )
  }
  if (state.data.length === 0) return <p className="message">這檔股票沒有可用的股價資料。</p>
  return <PriceDetails {...props} prices={state.data} />
}

function PriceDetails({
  stock,
  months,
  onMonthsChange,
  prices,
}: Props & { prices: DailyPrice[] }) {
  const [hovered, setHovered] = useState<number | null>(null)

  const averages = useMemo(() => {
    const closes = prices.map((price) => price.close)
    return AVERAGES.map((line) => ({ ...line, values: movingAverage(closes, line.period) }))
  }, [prices])

  const latest = prices.at(-1)!
  const index = hovered !== null && prices[hovered] ? hovered : prices.length - 1
  const shown = prices[index]!

  const rangeStart = monthsBefore(latest.date, months)
  const firstVisible = prices.findIndex((price) => price.date >= rangeStart)

  return (
    <>
      <p className="quote">
        <strong>{formatPrice(latest.close)}</strong>
        <span className={directionOf(latest.change)}>
          {formatChange(latest.change, changePercent(latest))}
        </span>
        <span className="muted">{latest.date} 收盤</span>
      </p>

      <section className="panel" aria-label="股價走勢">
        <div className="toolbar">
          <div className="ranges" role="group" aria-label="顯示範圍">
            {RANGES.map((range) => (
              <button
                key={range.months}
                type="button"
                aria-pressed={range.months === months}
                onClick={() => onMonthsChange(range.months)}
              >
                {range.label}
              </button>
            ))}
          </div>
          <span className="muted">空心紅 K 為收漲，實心綠 K 為收跌（與當日開盤相比）</span>
        </div>

        <dl className="readout">
          <Item label="日期" value={shown.date} />
          <Item label="開" value={formatPrice(shown.open)} />
          <Item label="高" value={formatPrice(shown.high)} />
          <Item label="低" value={formatPrice(shown.low)} />
          <Item label="收" value={formatPrice(shown.close)} />
          <Item label="量" value={formatLots(shown.volume)} />
          {averages.map(({ period, color, values }) => (
            <Item
              key={period}
              label={`${period} 日均線`}
              color={color}
              value={formatPrice(values[index])}
            />
          ))}
        </dl>

        <PriceChart
          label={`${stock.name}（${stock.code}）日 K 線、均線與成交量，最近 ${TABLE_DAYS} 日的數值列在下方表格`}
          prices={prices}
          averages={averages}
          firstVisible={firstVisible}
          onHover={setHovered}
        />
        <p className="muted note">
          股價未還原，除權息或股票分割時會出現跳空，均線也會受影響。上圖為股價（元），下圖為成交量（張）。
        </p>
      </section>

      <PriceTable prices={prices} days={TABLE_DAYS} />
    </>
  )
}

function Item({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div>
      <dt>
        {color && <span className="swatch" style={{ background: color }} />}
        {label}
      </dt>
      <dd>{value}</dd>
    </div>
  )
}
