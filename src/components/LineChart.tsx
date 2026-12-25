import { useId, useMemo, type PointerEvent } from 'react'
import { niceTicks } from '../lib/ticks.ts'

export interface LineSeries {
  key: string
  /** 線尾的文字，越短越好 */
  name: string
  color: string
  /** 和 dates 等長，null 代表還沒有資料 */
  values: (number | null)[]
  /** 含配息的數值。畫成虛線，和實線之間塗上淡色 */
  withDividends?: (number | null)[]
  /** 次要的線，例如本益比河流圖的邊界 */
  thin?: boolean
}

interface Props {
  label: string
  dates: string[]
  series: LineSeries[]
  formatAxis: (value: number) => string
  selected: number | null
  onSelect: (index: number | null) => void
  /** 在線尾標出名稱 */
  showNames?: boolean
}

type Point = [x: number, y: number]

/** 橫軸文字：一年多以內標月份，更長標年份。數量過多時間隔標示 */
export function timeTicks(dates: string[], limit = 7): { index: number; text: string }[] {
  const byYear = dates.length > 0 && Number(dates.at(-1)!.slice(0, 4)) - Number(dates[0]!.slice(0, 4)) > 1
  const length = byYear ? 4 : 7
  const starts = dates.flatMap((date, index) =>
    index > 0 && date.slice(0, length) !== dates[index - 1]!.slice(0, length) ? [index] : [],
  )
  const step = Math.ceil(starts.length / limit)
  return starts
    .filter((_, order) => (starts.length - 1 - order) % step === 0)
    .map((index) => {
      const [year, month] = dates[index]!.split('-')
      const text = byYear ? `${year} 年` : month === '01' ? `${year} 年` : `${Number(month)} 月`
      return { index, text }
    })
}

/** 把線尾的名稱往下推，互相不重疊。單位是圖表高度的百分比 */
function spreadLabels(items: { key: string; top: number }[], gap: number): Map<string, number> {
  const sorted = items.toSorted((a, b) => a.top - b.top)
  sorted.forEach((item, index) => {
    if (index > 0) item.top = Math.max(item.top, sorted[index - 1]!.top + gap)
  })
  // 推到超出下緣時，整組往上移
  const overflow = (sorted.at(-1)?.top ?? 0) - 100
  if (overflow > 0) {
    sorted.at(-1)!.top = 100
    for (let index = sorted.length - 2; index >= 0; index -= 1) {
      sorted[index]!.top = Math.min(sorted[index]!.top, sorted[index + 1]!.top - gap)
    }
  }
  return new Map(sorted.map(({ key, top }) => [key, top]))
}

/** 多條折線。用百分比定位，寬度改變時不需要重算，移動游標時也只重畫游標 */
export function LineChart(props: Props) {
  const { label, dates, series, formatAxis, selected, onSelect, showNames = series.length > 1 } = props
  const count = dates.length
  const scale = useMemo(() => {
    const values = series.flatMap(({ values, withDividends = [] }) => [...values, ...withDividends])
    const known = values.filter((value) => value !== null)
    const ticks = known.length > 0 ? niceTicks(Math.min(...known), Math.max(...known)) : [0, 1]
    return { ticks, bottom: ticks[0]!, top: ticks.at(-1)! }
  }, [series])
  const x = (index: number) => (count > 1 ? (index / (count - 1)) * 100 : 50)
  const y = (value: number) => ((scale.top - value) / (scale.top - scale.bottom)) * 100

  function handlePointer(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const index = Math.round(((event.clientX - left) / width) * (count - 1))
    onSelect(Math.min(Math.max(index, 0), count - 1))
  }

  const ends = series.flatMap(({ key, values, withDividends }) => {
    const value = (withDividends ?? values).findLast((item) => item !== null)
    return value === undefined ? [] : [{ key, top: y(value!) }]
  })
  const names = showNames ? spreadLabels(ends, 7) : new Map<string, number>()

  return (
    <div className={showNames ? 'line-chart with-names' : 'line-chart'} role="img" aria-label={label}>
      {scale.ticks.map((tick) => (
        <div
          key={tick}
          className={tick === 0 ? 'grid-line zero' : 'grid-line'}
          style={{ top: `${y(tick)}%` }}
        >
          <span>{formatAxis(tick)}</span>
        </div>
      ))}
      <div
        className="plot"
        onPointerMove={handlePointer}
        onPointerDown={handlePointer}
        onPointerLeave={() => onSelect(null)}
      >
        <Lines series={series} count={count} top={scale.top} bottom={scale.bottom} />
        {selected !== null && selected < count && (
          <>
            <div className="cursor line" style={{ left: `${x(selected)}%` }} />
            {series.map(({ key, color, values }) => {
              const value = values[selected]
              return value == null ? null : (
                <div
                  key={key}
                  className="dot"
                  style={{ left: `${x(selected)}%`, top: `${y(value)}%`, background: color }}
                />
              )
            })}
          </>
        )}
      </div>
      {timeTicks(dates).map(({ index, text }) => (
        <span key={index} className="time" style={{ left: `clamp(18px, ${x(index)}%, 100% - 18px)` }}>
          {text}
        </span>
      ))}
      {series.map(
        ({ key, name }) =>
          names.has(key) && (
            <span key={key} className="end-name" style={{ top: `${names.get(key)}%` }}>
              {name}
            </span>
          ),
      )}
    </div>
  )
}

/** 移動游標時不變的部分，獨立出來才不會跟著重畫 */
function Lines({ series, count, top, bottom }: {
  series: LineSeries[]
  count: number
  top: number
  bottom: number
}) {
  const id = useId()
  return useMemo(() => {
    const toPoints = (values: (number | null)[]): Point[][] => {
      const segments: Point[][] = []
      let current: Point[] | null = null
      values.forEach((value, index) => {
        if (value === null) {
          current = null
          return
        }
        if (!current) segments.push((current = []))
        const x = count > 1 ? (index / (count - 1)) * 100 : 50
        current.push([round(x), round(((top - value) / (top - bottom)) * 100)])
      })
      return segments
    }
    const path = (points: Point[]) => `M${points.map((point) => point.join(' ')).join('L')}`
    return (
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" key={id}>
        {series.map(({ key, color, values, withDividends, thin }) => {
          const price = toPoints(values)
          const total = withDividends ? toPoints(withDividends) : []
          return (
            <g key={key}>
              {total.map((points, index) => (
                <g key={index}>
                  {price[index] && (
                    <path
                      d={`${path(points)}L${price[index].toReversed().map((point) => point.join(' ')).join('L')}Z`}
                      fill={color}
                      opacity="0.13"
                    />
                  )}
                  <path className="line dashed" d={path(points)} stroke={color} vectorEffect="non-scaling-stroke" />
                </g>
              ))}
              {price.map((points, index) => (
                <path
                  key={index}
                  className={thin ? 'line thin' : 'line'}
                  d={path(points)}
                  stroke={color}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </g>
          )
        })}
      </svg>
    )
  }, [series, count, top, bottom, id])
}

const round = (value: number) => Math.round(value * 100) / 100
