import { unitOf } from './markets.ts'
import type { QuotesFile, UpcomingDividend } from './siteFiles.ts'
import type { Stock } from './stocks.ts'

/** 除權息預告的每股內容，例如「現金 1.9 元、配股 50 股／張」 */
export function describeUpcoming({ code, cash, stock, rights }: UpcomingDividend): string {
  const parts = [
    cash !== null && `現金 ${Number(cash.toFixed(4))} ${unitOf(code)}`,
    stock !== null && `配股 ${Number((stock * 1000).toFixed(2))} 股／張`,
    rights !== null && '現金增資',
  ].filter((part) => part !== false)
  return parts.join('、') || '尚未公告'
}

const DAY = 24 * 60 * 60_000

/** 2026-12-29 → 12/29（二） */
export function describeDay(date: string): string {
  const weekday = '日一二三四五六'[new Date(`${date}T00:00:00Z`).getUTCDay()]
  return `${date.slice(5).replace('-', '/')}（${weekday}）`
}

export interface UpcomingItem extends UpcomingDividend {
  info: Stock
  /** 還有幾天，今天是 0 */
  days: number
  close: number | null
  /** 這一次的現金股利占收盤價的百分比。金額還沒公告，或沒有現金時是 null */
  rate: number | null
}

/** 今天以後的除權息。公告包含已經過去的，以及網站查不到的代號，都略過 */
export const listUpcoming = (
  upcoming: UpcomingDividend[],
  quotes: QuotesFile,
  find: (code: string) => Stock | undefined,
  today: string,
): UpcomingItem[] =>
  upcoming.flatMap((item) => {
    const info = find(item.code)
    if (!info || item.date < today) return []
    const close = quotes[item.code]?.[1] ?? null
    return {
      ...item,
      info,
      days: Math.round((Date.parse(item.date) - Date.parse(today)) / DAY),
      close,
      rate: close !== null && item.cash !== null ? (item.cash / close) * 100 : null,
    }
  })
