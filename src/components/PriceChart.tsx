import {
  CandlestickSeries,
  createChart,
  HistogramSeries,
  LineSeries,
  type IChartApi,
  type IPrimitivePaneRenderer,
  type IPrimitivePaneView,
  type ISeriesApi,
  type ISeriesPrimitive,
  type SeriesAttachedParameter,
  type Time,
} from 'lightweight-charts'
import { useEffect, useRef } from 'react'
import type { Bar } from '../lib/bars.ts'
import { DOWN, resolveColor, UP } from '../lib/colors.ts'
import { formatAxisCount } from '../lib/format.ts'

export interface ChartLine {
  color: string
  values: (number | null)[]
  /** 次要的線，例如布林通道的上下緣 */
  thin?: boolean
}

/** 主圖下方的技術指標 */
export interface ChartPane {
  lines: ChartLine[]
  /** 柱狀圖，正數和負數使用漲跌的顏色 */
  histogram?: (number | null)[]
  /** 固定的上下限，例如 KD 是 0 到 100 */
  range?: [number, number]
}

/** 除權息日的標線，index 是第幾根 K 線 */
export interface ChartMark {
  index: number
  text: string
}

/** 上下排列的圖表共用同一個 group，游標和縮放才會同步。各圖的日期要先對齊 */
export type ChartGroup = Map<IChartApi, { series: ISeriesApi<'Candlestick'>; bars: ChartBar[] }>

/** 只有日期代表當天休市，圖上留空 */
export type ChartBar = Bar | { date: string }

interface Props {
  label: string
  bars: ChartBar[]
  /** 畫在主圖上的線，例如均線 */
  lines: ChartLine[]
  marks?: ChartMark[]
  panes?: ChartPane[]
  /** 幾股算一個成交量單位。沒有成交量的資料是 null，不畫成交量 */
  lotSize: number | null
  /** 畫面要顯示的第一筆資料位置 */
  firstVisible: number
  onHover: (index: number | null) => void
  group?: ChartGroup
  /** 多張圖上下排列時，只有最下面一張顯示時間 */
  hideTime?: boolean
  /** 顏色設定改變時要重畫 */
  theme: string
}

const isTraded = (bar: ChartBar): bar is Bar => 'close' in bar

export function PriceChart(props: Props) {
  const { label, bars, lines, marks, panes, lotSize, firstVisible, onHover, group, hideTime, theme } =
    props
  const container = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)

  useEffect(() => {
    const element = container.current!
    const color = (value: string) => resolveColor(value, element)
    const surface = color('var(--surface)')
    const up = color(UP)
    const down = color(DOWN)

    const chart = createChart(element, {
      autoSize: true,
      layout: {
        background: { color: surface },
        textColor: color('var(--muted)'),
        fontFamily: getComputedStyle(document.body).fontFamily,
        // 授權要求提供 TradingView 連結，這個標誌不能關掉
        attributionLogo: true,
        panes: { separatorColor: color('var(--line)'), enableResize: false },
      },
      localization: { locale: 'zh-TW', dateFormat: 'yyyy-MM-dd' },
      grid: { vertLines: { visible: false }, horzLines: { color: color('var(--grid)') } },
      rightPriceScale: {
        borderVisible: false,
        // 寬度固定，上下排列的圖表才會對齊
        minimumWidth: 68,
        // 不畫超出邊界、只露出一半的刻度文字
        entireTextOnly: true,
        scaleMargins: { top: marks?.length ? 0.14 : 0.06, bottom: 0.06 },
      },
      timeScale: {
        borderColor: color('var(--line)'),
        visible: !hideTime,
        // 視窗寬度改變時保持同一段日期，而不是保持 K 線粗細
        lockVisibleTimeRangeOnResize: true,
        // 預設下限 0.5 px，放不下「全部」的三十多年資料
        minBarSpacing: 0.02,
      },
      crosshair: { mode: 0 },
      // 手機上下滑動時捲動網頁，不要被圖表攔下；放開後也不繼續滑動，減少重畫
      handleScroll: { vertTouchDrag: false },
      // 多張圖上下排列時，滾輪用來捲動頁面
      handleScale: { mouseWheel: !group },
      kineticScroll: { touch: false, mouse: false },
    })
    chartRef.current = chart

    // 台股慣例紅漲綠跌。上漲用空心、下跌用實心，不靠顏色也能分辨
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: surface,
      borderUpColor: up,
      wickUpColor: up,
      downColor: down,
      borderDownColor: down,
      wickDownColor: down,
      // 最新價已經顯示在標題，圖上的標籤會和刻度重疊
      priceLineVisible: false,
      lastValueVisible: false,
    })
    candles.setData(
      bars.map((bar) => {
        if (!isTraded(bar)) return { time: bar.date }
        const { date, open, high, low, close } = bar
        return { time: date, open, high, low, close }
      }),
    )

    function addLine({ color: lineColor, values, thin }: ChartLine, pane: number) {
      const line = chart.addSeries(
        LineSeries,
        {
          color: color(lineColor),
          lineWidth: thin ? 1 : 2,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        },
        pane,
      )
      line.setData(
        bars.map(({ date }, index) => {
          const value = values[index]
          return value == null ? { time: date } : { time: date, value }
        }),
      )
      return line
    }
    for (const line of lines) addLine(line, 0)

    const volumeUp = color('var(--volume-up)')
    const volumeDown = color('var(--volume-down)')
    let volume: ISeriesApi<'Histogram'> | null = null
    if (lotSize !== null) {
      volume = chart.addSeries(
        HistogramSeries,
        {
          priceFormat: { type: 'custom', minMove: 1, formatter: formatAxisCount },
          priceLineVisible: false,
          lastValueVisible: false,
        },
        1,
      )
      volume.setData(
        bars.map((bar) =>
          isTraded(bar)
            ? {
                time: bar.date,
                value: bar.volume / lotSize,
                color: bar.close >= bar.open ? volumeUp : volumeDown,
              }
            : { time: bar.date },
        ),
      )
      volume.priceScale().applyOptions({ entireTextOnly: true, scaleMargins: { top: 0.1, bottom: 0 } })
    }

    panes?.forEach(({ lines: paneLines, histogram, range }, index) => {
      const pane = index + (volume ? 2 : 1)
      const scale = range && {
        autoscaleInfoProvider: () => ({ priceRange: { minValue: range[0], maxValue: range[1] } }),
      }
      if (histogram) {
        const columns = chart.addSeries(
          HistogramSeries,
          { priceLineVisible: false, lastValueVisible: false },
          pane,
        )
        columns.setData(
          bars.map(({ date }, at) => {
            const value = histogram[at]
            return value == null
              ? { time: date }
              : { time: date, value, color: value >= 0 ? volumeUp : volumeDown }
          }),
        )
      }
      for (const line of paneLines) {
        const series = addLine(line, pane)
        if (scale) series.applyOptions(scale)
        series.priceScale().applyOptions({ entireTextOnly: true })
      }
    })

    chart.panes().forEach((pane, index) => pane.setStretchFactor(index === 0 ? 3.4 : 1))

    if (marks?.length) {
      const style = { line: color('var(--mark)'), text: color('var(--text)'), background: surface }
      candles.attachPrimitive(new MarkLines(marks, style, true))
      volume?.attachPrimitive(new MarkLines(marks, style, false))
    }

    if (group) group.set(chart, { series: candles, bars })
    chart.subscribeCrosshairMove(({ time, logical, sourceEvent }) => {
      const index = time === undefined || logical === undefined ? null : logical
      // 由其他圖表帶動的移動沒有 sourceEvent，不能再傳回去
      if (group && !sourceEvent && index !== null) return
      onHover(index)
      group?.forEach(({ series, bars: others }, other) => {
        if (other === chart) return
        const bar = index === null ? undefined : others[index]
        if (!bar) return other.clearCrosshairPosition()
        // 休市日沒有價格，用前一個交易日的位置，仍然畫出日期線
        const near = others.slice(0, index! + 1).findLast(isTraded)
        other.setCrosshairPosition(near?.close ?? 0, bar.date, series)
      })
    })
    chart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (!range) return
      group?.forEach((_, other) => {
        const shown = other.timeScale().getVisibleLogicalRange()
        const isSame =
          shown && Math.abs(shown.from - range.from) < 0.01 && Math.abs(shown.to - range.to) < 0.01
        if (other !== chart && !isSame) other.timeScale().setVisibleLogicalRange(range)
      })
    })

    return () => {
      chartRef.current = null
      group?.delete(chart)
      chart.remove()
    }
  }, [bars, lines, marks, panes, lotSize, onHover, group, hideTime, theme])

  useEffect(() => {
    chartRef.current
      ?.timeScale()
      .setVisibleLogicalRange({ from: firstVisible - 0.5, to: bars.length - 0.5 })
  }, [bars, lines, marks, panes, lotSize, onHover, group, hideTime, theme, firstVisible])

  return (
    <div className={panes?.length ? `chart panes-${panes.length}` : 'chart'} role="group" aria-label={label}>
      {/* 內層用絕對定位，圖表才不會反過來撐大外層 */}
      <div ref={container} />
    </div>
  )
}

/** 除權息日的垂直虛線，主圖的上方另外標出每股金額。放不下時省略文字，再放不下時省略整條線 */
class MarkLines implements ISeriesPrimitive<Time> {
  #chart: SeriesAttachedParameter<Time>['chart'] | null = null
  readonly #views: IPrimitivePaneView[]

  constructor(
    marks: ChartMark[],
    style: { line: string; text: string; background: string },
    withText: boolean,
  ) {
    const renderer: IPrimitivePaneRenderer = {
      draw: (target) =>
        target.useMediaCoordinateSpace(({ context, mediaSize: { width, height } }) => {
          const scale = this.#chart?.timeScale()
          if (!scale) return
          context.save()
          context.font = `600 12px ${getComputedStyle(document.body).fontFamily}`
          context.textBaseline = 'top'
          context.lineWidth = 1
          let lastX = Infinity
          let lastText = Infinity
          for (const { index, text } of marks.toReversed()) {
            const x = scale.logicalToCoordinate(index as never)
            if (x === null || x < 0 || x > width || lastX - x < 9) continue
            lastX = x
            const half = context.measureText(text).width / 2
            const center = Math.min(Math.max(x, half + 2), width - half - 2)
            const hasText = withText && center + half + 6 < lastText
            context.strokeStyle = style.line
            context.setLineDash([4, 4])
            context.beginPath()
            context.moveTo(Math.round(x) + 0.5, hasText ? 18 : 0)
            context.lineTo(Math.round(x) + 0.5, height)
            context.stroke()
            if (!hasText) continue
            lastText = center - half
            context.fillStyle = style.background
            context.fillRect(center - half - 2, 0, half * 2 + 4, 17)
            context.fillStyle = style.text
            context.fillText(text, center - half, 3)
          }
          context.restore()
        }),
    }
    this.#views = [{ zOrder: () => 'top', renderer: () => renderer }]
  }

  attached({ chart }: SeriesAttachedParameter<Time>) {
    this.#chart = chart
  }

  detached() {
    this.#chart = null
  }

  paneViews() {
    return this.#views
  }
}
