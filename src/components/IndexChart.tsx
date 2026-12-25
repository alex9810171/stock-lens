import { lazy, Suspense, useMemo, useState } from 'react'
import { BAR_NAMES, BAR_SIZES, toBars } from '../lib/bars.ts'
import { AVERAGES, SERIES } from '../lib/colors.ts'
import { daysBefore, monthsBefore, periodLabel } from '../lib/dates.ts'
import {
  directionOf,
  formatAxisNumber,
  formatDigits,
  formatGrowth,
  formatMoney,
  formatMove,
  formatPrice,
  formatVolume,
} from '../lib/format.ts'
import { PRICE_RANGES } from '../lib/history.ts'
import { periodStart, returnSince } from '../lib/performance.ts'
import { changePercent, movingAverage, yearRange, type DailyPrice } from '../lib/prices.ts'
import { settings, updateSettings } from '../lib/settings.ts'
import { useStore } from '../lib/storage.ts'
import { useChartTheme } from '../lib/theme.ts'
import { ChoiceButtons } from './ChoiceButtons.tsx'
import { DataTable } from './DataTable.tsx'
import { LineChart } from './LineChart.tsx'
import { Readout } from './Readout.tsx'
import { SectionFrame } from './SectionFrame.tsx'
import { Stats } from './Stats.tsx'

// 圖表程式比較大，看走勢圖時才載入
const PriceChart = lazy(() =>
  import('./PriceChart.tsx').then((module) => ({ default: module.PriceChart })),
)

const TABLE_DAYS = 60

interface Props {
  name: string
  prices: DailyPrice[]
  digits?: number
  /** volume 是成交金額（台股指數）還是股數（美股指數） */
  volume?: 'money' | 'shares'
  /** 一天只有一個數字的資料（匯率）畫成折線 */
  line?: boolean
  note: string
}

/** 指數、類股和匯率的走勢、區間漲跌和每日數字。範圍和 K 線週期與個股共用設定 */
export function IndexChart({ name, prices, digits = 2, volume = 'money', line, note }: Props) {
  const { months, barSize } = useStore(settings)
  const theme = useChartTheme()
  const [hovered, setHovered] = useState<number | null>(null)
  const size = line ? 'day' : barSize
  const bars = useMemo(() => toBars(prices, size), [prices, size])
  const averages = useMemo(() => {
    const closes = bars.map(({ close }) => close)
    return AVERAGES.map((item) => ({ ...item, values: movingAverage(closes, item.period) }))
  }, [bars])

  const latest = prices.at(-1)!
  const rangeStart = monthsBefore(latest.date, months)
  const firstVisible = Math.max(0, bars.findIndex(({ date }) => date >= rangeStart))
  const index = hovered !== null && bars[hovered] ? hovered : bars.length - 1
  const shown = bars[index]!
  // 開放資料的大盤指數沒有成交金額，不畫空白的成交量
  const hasVolume = prices.some((price) => price.volume > 0)
  const format = (value: number) => formatDigits(value, digits)
  const formatTraded = (value: number) =>
    value === 0 ? '—' : volume === 'money' ? `${formatMoney(value)}元` : formatVolume(value, 1)
  const volumeName = volume === 'money' ? '成交金額' : '成交量'

  return (
    <SectionFrame
      label={`${name}走勢`}
      lead={
        <ChoiceButtons
          label="顯示範圍"
          options={PRICE_RANGES}
          value={months}
          onChange={(value) => updateSettings({ months: value })}
        />
      }
      tools={
        !line && (
          <ChoiceButtons
            label="K 線週期"
            options={BAR_SIZES}
            value={barSize}
            onChange={(value) => updateSettings({ barSize: value })}
          />
        )
      }
      chart={
        <>
          <Readout
            items={
              line
                ? [{ value: shown.date }, { label: name, value: format(shown.close) }]
                : [
                    { value: shown.date },
                    { label: '開', value: format(shown.open) },
                    { label: '高', value: format(shown.high) },
                    { label: '低', value: format(shown.low) },
                    { label: '收', value: format(shown.close) },
                    ...(hasVolume ? [{ label: volumeName, value: formatTraded(shown.volume) }] : []),
                    ...averages.map(({ period, color, values }) => ({
                      label: `${period} ${BAR_NAMES[size]}均線`,
                      value: formatPrice(values[index]),
                      color,
                    })),
                  ]
            }
          />
          {line ? (
            <RateLine name={name} prices={prices} first={firstVisible} hovered={hovered} onHover={setHovered} />
          ) : (
            <Suspense fallback={<div className="chart" />}>
              <PriceChart
                label={`${name}${BAR_NAMES[size]} K 線和均線，數值可切換到表格查看`}
                bars={bars}
                lines={averages}
                lotSize={hasVolume ? 1 : null}
                firstVisible={firstVisible}
                onHover={setHovered}
                theme={theme}
              />
            </Suspense>
          )}
          <Performance prices={prices} format={format} />
        </>
      }
      table={() => (
        <DataTable
          headings={
            line
              ? ['日期', name, '漲跌']
              : ['日期', '開盤', '最高', '最低', '收盤', '漲跌', ...(hasVolume ? [volumeName] : [])]
          }
          rows={prices
            .slice(-TABLE_DAYS)
            .reverse()
            .map((price) => {
              const move = (
                <span className={directionOf(price.change)}>
                  {formatMove(price.change, changePercent(price), digits)}
                </span>
              )
              return {
                key: price.date,
                cells: line
                  ? [price.date, format(price.close), move]
                  : [
                      price.date,
                      format(price.open),
                      format(price.high),
                      format(price.low),
                      format(price.close),
                      move,
                      ...(hasVolume ? [formatTraded(price.volume)] : []),
                    ],
              }
            })}
        />
      )}
      note={note}
    />
  )
}

/** 匯率的折線。只畫選擇的範圍，縱軸才不會被很久以前的數字拉大 */
function RateLine({ name, prices, first, hovered, onHover }: {
  name: string
  prices: DailyPrice[]
  first: number
  hovered: number | null
  onHover: (index: number | null) => void
}) {
  const { dates, series } = useMemo(() => {
    const visible = prices.slice(first)
    return {
      dates: visible.map(({ date }) => date),
      series: [{ key: name, name, color: SERIES, values: visible.map(({ close }) => close) }],
    }
  }, [name, prices, first])
  return (
    <LineChart
      label={`${name}走勢，數值可切換到表格查看`}
      dates={dates}
      series={series}
      formatAxis={formatAxisNumber}
      selected={hovered === null ? null : hovered - first}
      onSelect={(index) => onHover(index === null ? null : index + first)}
    />
  )
}

/** 近一年的高低點和各期間的漲跌。資料不夠長的期間不列出 */
function Performance({ prices, format }: { prices: DailyPrice[]; format: (value: number) => string }) {
  const latest = prices.at(-1)!
  const { highest, lowest } = yearRange(prices)
  const year = periodLabel(prices[0]!.date, latest.date, 12)
  const periods = [
    { label: '近 1 週', start: periodStart(latest.date, '1w') },
    { label: '近 1 個月', start: periodStart(latest.date, '1m') },
    { label: '近 3 個月', start: periodStart(latest.date, '3m') },
    { label: '今年以來', start: daysBefore(`${latest.date.slice(0, 4)}-01-01`, 1) },
    { label: '近 1 年', start: periodStart(latest.date, '1y') },
  ]
  return (
    <Stats
      items={[
        { label: `${year}最高`, value: format(highest.high) },
        { label: `${year}最低`, value: format(lowest.low) },
        ...periods.flatMap(({ label, start }) => {
          const growth = returnSince(prices, start, false)
          return growth === null ? [] : [{ label, value: formatGrowth(growth), tone: directionOf(growth) }]
        }),
      ]}
    />
  )
}
