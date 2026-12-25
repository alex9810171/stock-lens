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

/** 減資和分割會停止交易一段時間。連假最長也是這個天數左右，但連假後有參考價，不會誤判 */
const HALT_DAYS = 6

/**
 * 股價有沒有無法解釋的跳動：停止交易一段時間後恢復，沒有參考價，也沒有除權息或分割紀錄。
 * 這通常是減資，要另外查詢參考價才能計算還原價。
 */
export function hasUnexplainedHalt(
  prices: DailyPrice[],
  dividends: DividendRecord[],
  splits: SplitRecord[],
): boolean {
  const known = new Set([...dividends, ...splits].map(({ date }) => date))
  return prices.some(({ date, change }, index) => {
    const previous = prices[index - 1]
    return (
      previous !== undefined &&
      change === null &&
      !known.has(date) &&
      previous.date <= daysBefore(date, HALT_DAYS)
    )
  })
}

const isValid = ({ before, after }: { before: number; after: number }) => before > 0 && after > 0

/**
 * 計算台股的還原價。假設在除權息日用參考價買回同一檔，不扣稅費，和美股還原價的算法相同。
 * splitClose 只還原分割，用來計算股價漲跌；adjClose 另外還原股利，用來計算含息報酬。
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

  let splitFactor = 1
  let factor = 1
  let next = 0
  // 從最新的一天往回算，越過除權息日之後，更早的價格都要乘上比例
  return prices
    .toReversed()
    .map((price) => {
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
