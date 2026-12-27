import { daysBefore } from './dates.ts'
import type { DailyPrice } from './prices.ts'

/** 除權息當天的紀錄。股價和金額都是原幣別。 */
export interface DividendRecord {
  /** 除權息交易日 */
  date: string
  /** 除息、除權，或同一天兩者都有 */
  kind: '息' | '權' | '權息'
  /** 除權息前一天的收盤價 */
  before: number
  /** 除權息當天的參考價 */
  after: number
  /** 權值加息值，也就是參考價比前一天收盤價少多少 */
  value: number
}

/** 上市寫「息」「權」「權息」，上櫃寫「除息」「除權」「除權息」，統一成上市的寫法 */
export function toDividendKind(text: string): DividendRecord['kind'] {
  const [hasStock, hasCash] = [text.includes('權'), text.includes('息')]
  return hasStock && hasCash ? '權息' : hasStock ? '權' : '息'
}

/** 股票分割、反分割、面額變更或減資。前後價格的比例就是調整比例 */
export interface SplitRecord {
  /** 恢復交易日 */
  date: string
  before: number
  after: number
  /** 減資可能同時退還現金，價格比例不等於股數比例 */
  isReduction?: boolean
}

/** 減資和分割會停止交易一段時間 */
const HALT_DAYS = 6
/** 停止交易前後的收盤價差距超過這個比例，才可能是減資。冷門股只是幾天沒有成交，差距很小 */
const HALT_CHANGE = 0.07

/** 前一個交易日之後到這一天，有沒有任何紀錄。除息日遇到颱風休市時，會算在下一個交易日 */
const isExplained = (events: { date: string }[], previous: string, date: string) =>
  events.some((event) => event.date > previous && event.date <= date)

/**
 * 無法解釋的停牌跳動：停止交易一段時間後恢復，股價差很多，卻沒有參考價，也沒有除權息或分割紀錄。
 * 這通常是減資。回傳恢復交易的日期，由舊到新。
 */
export function unexplainedHalts(
  prices: DailyPrice[],
  dividends: DividendRecord[],
  splits: SplitRecord[],
): string[] {
  const events = [...dividends, ...splits]
  return prices.flatMap(({ date, change, close }, index) => {
    const previous = prices[index - 1]
    const isHalt =
      previous !== undefined &&
      change === null &&
      previous.date <= daysBefore(date, HALT_DAYS) &&
      Math.abs(close / previous.close - 1) > HALT_CHANGE &&
      !isExplained(events, previous.date, date)
    return isHalt ? [date] : []
  })
}

/** 來源的除權息紀錄從這一天開始，更早的還原價會漏掉除權息 */
const RECORDS_START = '2003-05-01'
/** 上櫃的紀錄比較晚開始。有些上市股票當時還在上櫃，所以要由股價判斷有沒有漏掉 */
const OTC_RECORDS_START = '2008-09-01'

const isValid = ({ before, after }: { before: number; after: number }) => before > 0 && after > 0

/**
 * 從哪一天起的還原價是完整的：除權息紀錄開始之後，而且之後沒有查不到紀錄的減資。
 */
export function adjustedSince(
  prices: DailyPrice[],
  dividends: DividendRecord[],
  splits: SplitRecord[],
): string {
  const events = [...dividends, ...splits]
  // 股價有除權息的跡象（沒有參考價，收盤價又不連續），卻沒有紀錄。
  // 之後的年份也有這種日子，但那是興櫃或上櫃轉上市的第一天，不是漏掉紀錄
  const missed = prices.findLast(({ date, change, adjusted }, index) => {
    const previous = prices[index - 1]
    return (
      date < OTC_RECORDS_START &&
      adjusted &&
      change === null &&
      previous !== undefined &&
      !isExplained(events, previous.date, date)
    )
  })
  const halt = unexplainedHalts(prices, dividends, splits).at(-1)
  return [RECORDS_START, missed?.date ?? '', halt ?? ''].sort().at(-1)!
}

/**
 * 計算台股的還原價。假設在除權息日用參考價買回同一檔，不扣稅費，和美股還原價的算法相同。
 * splitClose 只還原分割，用來計算股價漲跌；adjClose 另外還原股利，用來計算含息報酬。
 * 紀錄不完整的早期股價不附上這兩個欄位。
 */
export function withAdjustedCloses(
  prices: DailyPrice[],
  dividends: DividendRecord[],
  splits: SplitRecord[],
): DailyPrice[] {
  const events = [
    ...dividends.filter(isValid).map((row) => ({ ...row, isSplit: false })),
    ...splits.filter(isValid).map((row) => ({ ...row, isSplit: true })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1))

  const since = adjustedSince(prices, dividends, splits)
  let splitFactor = 1
  let factor = 1
  let next = 0
  // 從最新的一天往回算，越過除權息日之後，更早的價格都要乘上比例
  return prices
    .toReversed()
    .map((price) => {
      if (price.date < since) return price
      while (next < events.length && events[next]!.date > price.date) {
        const { before, after, isSplit } = events[next]!
        factor *= after / before
        if (isSplit) splitFactor *= after / before
        next += 1
      }
      return { ...price, splitClose: price.close * splitFactor, adjClose: price.close * factor }
    })
    .reverse()
}

/**
 * 把分割前的股價、漲跌和成交量換算成現在的單位，沒有還原除權息。公開版使用，和美股的股價相同。
 * 恢復交易那天的漲跌，改成和分割後的參考價相比。
 */
export function toSplitAdjusted(prices: DailyPrice[], splits: SplitRecord[]): DailyPrice[] {
  const events = splits.filter(isValid).sort((a, b) => (a.date < b.date ? 1 : -1))
  let factor = 1
  let next = 0
  return prices
    .toReversed()
    .map((price) => {
      while (next < events.length && events[next]!.date > price.date) {
        factor *= events[next]!.after / events[next]!.before
        next += 1
      }
      const resumed = events[next]?.date === price.date ? events[next] : undefined
      const change = resumed ? price.close - resumed.after : price.change
      return {
        ...price,
        open: price.open * factor,
        high: price.high * factor,
        low: price.low * factor,
        close: price.close * factor,
        volume: Math.round(price.volume / factor),
        change: change === null ? null : change * factor,
        adjusted: price.adjusted && !resumed,
        isConverted: true,
      }
    })
    .reverse()
}

/** 股利也換算成現在的單位，才能和 toSplitAdjusted 換算過的股價一起使用 */
export function toSplitAdjustedDividends(
  dividends: DividendRecord[],
  splits: SplitRecord[],
): DividendRecord[] {
  const events = splits.filter(isValid)
  return dividends.map((row) => {
    const factor = events
      .filter(({ date }) => date > row.date)
      .reduce((product, { before, after }) => product * (after / before), 1)
    return factor === 1
      ? row
      : { ...row, before: row.before * factor, after: row.after * factor, value: row.value * factor }
  })
}

/** 美股價格 1 元以上只有小數 2 位，未滿 1 元有 6 位。這是四捨五入造成的最大誤差 */
const roundingError = (value: number) => (value < 1 ? 5e-7 : 0.005)

/**
 * 由美股的收盤價和還原價推算除息日和每股金額。
 * 金額是近似值，最多相差約 0.02 元。比四捨五入誤差還小的配息（例如每股 0.01 元）無法分辨，不會列出。
 */
export function inferUsDividends(prices: DailyPrice[]): DividendRecord[] {
  return prices.flatMap((price, index) => {
    const previous = prices[index - 1]
    if (!previous?.adjClose || !price.adjClose) return []
    const ratio = previous.adjClose / previous.close / (price.adjClose / price.close)
    const value = previous.close * (1 - ratio)
    // 四個價格各自四捨五入，最壞的情況是誤差全部加在一起
    const uncertainty =
      previous.close *
      [previous.adjClose, price.adjClose, previous.close, price.close].reduce(
        (sum, item) => sum + roundingError(item) / item,
        0,
      )
    if (value <= uncertainty) return []
    return [
      {
        date: price.date,
        kind: '息' as const,
        before: previous.close,
        after: previous.close - value,
        value,
      },
    ]
  })
}

/** 某段期間（不含起始日）的除權息 */
export const dividendsBetween = (dividends: DividendRecord[], start: string, end: string) =>
  dividends.filter(({ date }) => date > start && date <= end)
