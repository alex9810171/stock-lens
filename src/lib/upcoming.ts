import type { UpcomingDividend } from './siteFiles.ts'

/** 除權息預告的每股內容，例如「現金 1.9 元、配股 50 股／張」 */
export function describeUpcoming({ cash, stock, rights }: UpcomingDividend): string {
  const parts = [
    cash !== null && `現金 ${Number(cash.toFixed(4))} 元`,
    stock !== null && `配股 ${Number((stock * 1000).toFixed(2))} 股／張`,
    rights !== null && '現金增資',
  ].filter((part) => part !== false)
  return parts.join('、') || '尚未公告'
}
