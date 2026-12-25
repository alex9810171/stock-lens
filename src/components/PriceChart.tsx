import {
  CandlestickSeries,
  createChart,
  HistogramSeries,
  LineSeries,
  type IChartApi,
} from 'lightweight-charts'
import { useEffect, useRef } from 'react'
import { DOWN, UP } from '../lib/colors.ts'
import { formatAxisLots } from '../lib/format.ts'
import type { DailyPrice } from '../lib/prices.ts'

export interface AverageLine {
  period: number
  color: string
  values: (number | null)[]
}

interface Props {
  label: string
  prices: DailyPrice[]
  averages: AverageLine[]
  /** 畫面要顯示的第一筆資料位置 */
  firstVisible: number
  onHover: (index: number | null) => void
}

const SURFACE = '#ffffff'

export function PriceChart({ label, prices, averages, firstVisible, onHover }: Props) {
  const container = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)

  useEffect(() => {
    const chart = createChart(container.current!, {
      autoSize: true,
      layout: {
        background: { color: SURFACE },
        textColor: '#5c6166',
        fontFamily: getComputedStyle(document.body).fontFamily,
        // 授權要求提供 TradingView 連結，這個標誌不能關掉
        attributionLogo: true,
        panes: { separatorColor: '#e3e5e8', enableResize: false },
      },
      localization: { locale: 'zh-TW', dateFormat: 'yyyy-MM-dd' },
      grid: { vertLines: { visible: false }, horzLines: { color: '#eef0f2' } },
      rightPriceScale: { borderVisible: false },
      timeScale: {
        borderColor: '#e3e5e8',
        // 視窗寬度改變時保持同一段日期，而不是保持 K 線粗細
        lockVisibleTimeRangeOnResize: true,
        // 預設下限 0.5 px，放不下「全部」的三十多年資料
        minBarSpacing: 0.02,
      },
      crosshair: { mode: 0 },
    })
    chartRef.current = chart

    // 台股慣例紅漲綠跌。上漲用空心、下跌用實心，不靠顏色也能分辨
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: SURFACE,
      borderUpColor: UP,
      wickUpColor: UP,
      downColor: DOWN,
      borderDownColor: DOWN,
      wickDownColor: DOWN,
      // 最新價已經顯示在標題，圖上的標籤會和刻度重疊
      priceLineVisible: false,
      lastValueVisible: false,
    })
    candles.setData(
      prices.map(({ date, open, high, low, close }) => ({ time: date, open, high, low, close })),
    )

    for (const { color, values } of averages) {
      const line = chart.addSeries(LineSeries, {
        color,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      })
      line.setData(
        prices.map(({ date }, index) => {
          const value = values[index]
          return value == null ? { time: date } : { time: date, value }
        }),
      )
    }

    const volume = chart.addSeries(
      HistogramSeries,
      {
        priceFormat: { type: 'custom', minMove: 1, formatter: formatAxisLots },
        priceLineVisible: false,
        lastValueVisible: false,
      },
      1,
    )
    volume.setData(
      prices.map(({ date, open, close, volume: shares }) => ({
        time: date,
        value: shares / 1000,
        color: close >= open ? '#eda3a3' : '#7fc48b',
      })),
    )
    // 不畫超出邊界、只露出一半的刻度文字
    volume.priceScale().applyOptions({ entireTextOnly: true })
    const [pricePane, volumePane] = chart.panes()
    pricePane?.setStretchFactor(3)
    volumePane?.setStretchFactor(1)

    chart.subscribeCrosshairMove(({ time, logical }) => {
      onHover(time === undefined || logical === undefined ? null : logical)
    })

    return () => {
      chartRef.current = null
      chart.remove()
    }
  }, [prices, averages, onHover])

  useEffect(() => {
    chartRef.current
      ?.timeScale()
      .setVisibleLogicalRange({ from: firstVisible - 0.5, to: prices.length + 0.5 })
  }, [prices, averages, onHover, firstVisible])

  return (
    <div className="chart" role="group" aria-label={label}>
      {/* 內層用絕對定位，圖表才不會反過來撐大外層 */}
      <div ref={container} />
    </div>
  )
}
