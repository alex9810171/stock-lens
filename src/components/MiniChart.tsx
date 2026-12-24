import type { PointerEvent } from 'react'
import { SERIES } from '../lib/colors.ts'
import { niceTicks } from '../lib/ticks.ts'

export interface ChartPoint {
  key: string
  /** null 會在圖上留白 */
  value: number | null
  color?: string
  /** 橫軸文字，只有需要標示的位置才給 */
  tick?: string
}

interface Props {
  kind: 'bars' | 'line'
  label: string
  /** 至少要有一筆有數值 */
  points: ChartPoint[]
  formatAxis: (value: number) => string
  selected: number | null
  onSelect: (index: number | null) => void
}

/** 長條圖或折線圖。長條圖一定從 0 開始，折線圖只顯示數值所在的範圍。 */
export function MiniChart({ kind, label, points, formatAxis, selected, onSelect }: Props) {
  const values = points.flatMap(({ value }) => (value === null ? [] : [value]))
  if (kind === 'bars') values.push(0)
  const ticks = niceTicks(Math.min(...values), Math.max(...values))
  const bottom = ticks[0]!
  const top = ticks.at(-1)!

  // 位置都用百分比，寬度改變時不需要重算
  const x = (index: number) => ((index + 0.5) / points.length) * 100
  const y = (value: number) => ((top - value) / (top - bottom)) * 100

  function handlePointer(event: PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const index = Math.floor(((event.clientX - left) / width) * points.length)
    onSelect(Math.min(Math.max(index, 0), points.length - 1))
  }

  const active = selected === null ? undefined : points[selected]

  return (
    <div className="mini-chart" role="img" aria-label={label}>
      {ticks.map((tick) => (
        <div
          key={tick}
          className={tick === 0 && kind === 'bars' ? 'grid-line zero' : 'grid-line'}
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
        {active && <div className={`cursor ${kind}`} style={cursorStyle(kind, selected!, points.length)} />}
        {kind === 'bars' ? (
          points.map(({ key, value, color = SERIES }, index) =>
            value === null ? null : (
              <div
                key={key}
                className={value < 0 ? 'bar negative' : 'bar'}
                style={{
                  left: `${x(index)}%`,
                  width: `${70 / points.length}%`,
                  top: `${y(Math.max(value, 0))}%`,
                  height: `${y(Math.min(value, 0)) - y(Math.max(value, 0))}%`,
                  background: color,
                }}
              />
            ),
          )
        ) : (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <path d={linePath(points, x, y)} stroke={SERIES} vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        {kind === 'line' && active?.value != null && (
          <div className="dot" style={{ left: `${x(selected!)}%`, top: `${y(active.value)}%` }} />
        )}
      </div>
      {points.map(
        ({ key, tick }, index) =>
          tick && (
            // 靠近左緣時往右移，避免文字超出圖表
            <span key={key} className="time" style={{ left: `max(22px, ${x(index)}%)` }}>
              {tick}
            </span>
          ),
      )}
    </div>
  )
}

const cursorStyle = (kind: Props['kind'], index: number, count: number) =>
  kind === 'bars'
    ? { left: `${(index / count) * 100}%`, width: `${100 / count}%` }
    : { left: `${((index + 0.5) / count) * 100}%` }

function linePath(points: ChartPoint[], x: (index: number) => number, y: (value: number) => number) {
  let connected = false
  return points
    .map(({ value }, index) => {
      const command = value === null ? '' : `${connected ? 'L' : 'M'}${x(index)} ${y(value)}`
      connected = value !== null
      return command
    })
    .join('')
}
