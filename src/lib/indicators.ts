// 技術指標。參數採用台灣看盤軟體的慣例，資料天數不足的位置是 null。
import type { Bar } from './bars.ts'
import { movingAverage } from './prices.ts'

type Series = (number | null)[]

/** 指數移動平均，從第一筆開始計算 */
function ema(values: number[], period: number): number[] {
  const weight = 2 / (period + 1)
  let average = values[0] ?? 0
  return values.map((value) => (average += (value - average) * weight))
}

/** 前面幾筆還受到起始值影響，不顯示 */
const hideFirst = (values: number[], count: number): Series =>
  values.map((value, index) => (index < count ? null : value))

/** KD（9, 3, 3）。RSV 是收盤價在近 9 根高低點之間的位置，K 和 D 從 50 開始平滑 */
export function stochastic(bars: Pick<Bar, 'high' | 'low' | 'close'>[], period = 9) {
  let k = 50
  let d = 50
  const points = bars.map(({ close }, index) => {
    if (index < period - 1) return null
    const recent = bars.slice(index - period + 1, index + 1)
    const high = Math.max(...recent.map((bar) => bar.high))
    const low = Math.min(...recent.map((bar) => bar.low))
    const rsv = high === low ? 50 : ((close - low) / (high - low)) * 100
    k = (k * 2 + rsv) / 3
    d = (d * 2 + k) / 3
    return { k, d }
  })
  return { k: points.map((point) => point?.k ?? null), d: points.map((point) => point?.d ?? null) }
}

/** MACD（12, 26, 9）。DIF 是快慢均線的差，柱狀圖是 DIF 減去訊號線 */
export function macd(closes: number[], fast = 12, slow = 26, smooth = 9) {
  const slowLine = ema(closes, slow)
  const dif = ema(closes, fast).map((value, index) => value - slowLine[index]!)
  const signal = ema(dif, smooth)
  const hidden = slow - 1
  return {
    dif: hideFirst(dif, hidden),
    signal: hideFirst(signal, hidden + smooth - 1),
    histogram: hideFirst(
      dif.map((value, index) => value - signal[index]!),
      hidden + smooth - 1,
    ),
  }
}

/** RSI，用 Wilder 平滑。全部上漲是 100，沒有漲跌是 50 */
export function rsi(closes: number[], period = 14): Series {
  let gain = 0
  let loss = 0
  return closes.map((close, index) => {
    if (index === 0) return null
    const change = close - closes[index - 1]!
    const up = Math.max(change, 0)
    const down = Math.max(-change, 0)
    if (index <= period) {
      gain += up / period
      loss += down / period
      if (index < period) return null
    } else {
      gain = (gain * (period - 1) + up) / period
      loss = (loss * (period - 1) + down) / period
    }
    return gain + loss === 0 ? 50 : (gain / (gain + loss)) * 100
  })
}

/** 布林通道：20 根均線，上下各 2 個標準差 */
export function bollinger(closes: number[], period = 20, width = 2) {
  const middle = movingAverage(closes, period)
  const deviation = closes.map((_, index) => {
    const average = middle[index]
    if (average == null) return null
    const recent = closes.slice(index - period + 1, index + 1)
    return Math.sqrt(recent.reduce((sum, value) => sum + (value - average) ** 2, 0) / period)
  })
  const shift = (direction: number): Series =>
    middle.map((value, index) =>
      value === null ? null : value + direction * width * deviation[index]!,
    )
  return { middle, upper: shift(1), lower: shift(-1) }
}
