// 找出持股期間發生過、但交易紀錄還沒有的分割和配息，讓使用者一次補上。
import { daysBefore } from './dates.ts'
import type { DividendRecord, SplitRecord } from './dividends.ts'
import { isUsCode } from './markets.ts'
import { buildPositions, type Trade } from './portfolio.ts'

export interface CompanyEvents {
  dividends: DividendRecord[]
  splits: SplitRecord[]
}

/** 股利通常在除息後一到兩個月發放，這段期間內的紀錄都算同一次 */
const PAY_WITHIN_DAYS = 75
const SPLIT_WITHIN_DAYS = 30
/** 美國公司配息給外國人，一般先扣 30% 稅 */
export const US_DIVIDEND_TAX = 0.3

/**
 * 由分割前後的價格推算 1 股變成幾股。
 * 參考價只到小數 2 位，除出來會是 4.0002 這種數字，很接近整數或 0.5 的倍數時取整。
 */
export function splitRatio(before: number, after: number): number {
  const isMerge = before < after
  const size = isMerge ? after / before : before / after
  const nice = Math.round(size * 2) / 2
  const exact = Math.abs(size - nice) / size < 0.004 ? nice : size
  return Number((isMerge ? 1 / exact : exact).toFixed(6))
}

const cents = (value: number) => Math.round(value * 100) / 100

/** 某一天開盤前持有的股數 */
export function sharesBefore(trades: Trade[], code: string, date: string): number {
  const earlier = trades.filter((trade) => trade.code === code && trade.date < date)
  try {
    return buildPositions(earlier)[0]?.shares ?? 0
  } catch {
    return 0
  }
}

/** 找到並移除第一筆符合的紀錄，同一筆不能對應到兩次配息 */
function take(trades: Trade[], from: string, to: string): boolean {
  const index = trades.findIndex(({ date }) => date >= from && date <= to)
  if (index < 0) return false
  trades.splice(index, 1)
  return true
}

/** rateOn 回傳某一天的匯率，查不到時不產生美股的建議 */
export function suggestTrades(
  trades: Trade[],
  events: Map<string, CompanyEvents>,
  rateOn: (date: string) => number | undefined,
  newId: () => string,
): Trade[] {
  const suggestions: Trade[] = []
  for (const [code, { dividends, splits }] of events) {
    const own = trades.filter((trade) => trade.code === code)
    const first = own.reduce((earliest, { date }) => (date < earliest ? date : earliest), '9999')
    const isUs = isUsCode(code)
    const known = {
      split: own.filter(({ kind }) => kind === 'split'),
      cash: own.filter(({ kind }) => kind === 'cash').sort((a, b) => (a.date < b.date ? -1 : 1)),
      stock: own.filter(({ kind }) => kind === 'stock').sort((a, b) => (a.date < b.date ? -1 : 1)),
    }
    // 分割會改變之後的股數，所以要先補上，再計算配息
    const all = [...own]
    const add = (trade: Trade) => {
      suggestions.push(trade)
      all.push(trade)
    }
    const later = (date: string, days: number) => daysBefore(date, -days)
    const base = (date: string) => {
      const rate = isUs ? rateOn(date) : 1
      return rate === undefined ? null : { id: newId(), date, code, rate }
    }

    for (const { date, before, after, isReduction } of splits) {
      // 減資可能退還現金，不能只用價格推算股數
      if (isReduction || date <= first || sharesBefore(all, code, date) <= 0) continue
      if (take(known.split, daysBefore(date, SPLIT_WITHIN_DAYS), later(date, SPLIT_WITHIN_DAYS))) continue
      const common = base(date)
      if (common) add({ ...common, kind: 'split', ratio: splitRatio(before, after) })
    }
    for (const { date, kind, before, after, value } of dividends) {
      if (date <= first) continue
      const shares = sharesBefore(all, code, date)
      // 除權和除息在同一天時，沒有各自的金額，不能推算
      if (shares <= 0 || kind === '權息') continue
      const isCash = kind === '息'
      if (take(isCash ? known.cash : known.stock, date, later(date, PAY_WITHIN_DAYS))) continue
      const common = base(date)
      if (!common) continue
      if (isCash) {
        // 台股的現金股利發放到元，元以下捨去
        const amount = isUs ? cents(shares * value) : Math.floor(shares * value + 1e-6)
        if (amount <= 0) continue
        add({ ...common, kind: 'cash', amount, tax: isUs ? cents(amount * US_DIVIDEND_TAX) : 0 })
      } else {
        const extra = Math.floor(shares * (before / after - 1) + 1e-6)
        if (extra > 0) add({ ...common, kind: 'stock', shares: extra })
      }
    }
  }
  return suggestions.sort((a, b) => (a.date < b.date ? -1 : 1))
}
