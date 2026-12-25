// 投資組合的儲存。資料存在瀏覽器，本機版另外備份到 local/backup。
import type { Portfolio, Trade } from './portfolio.ts'
import { parsePortfolioData } from './portfolioFile.ts'
import { createStore } from './storage.ts'

export const portfolioStore = createStore('stock-lens:portfolios', parsePortfolioData)

/** 所有修改都經過這裡，才會更新時間並觸發備份 */
export function changePortfolios(change: (portfolios: Portfolio[]) => Portfolio[]) {
  portfolioStore.set((data) => ({
    ...data,
    portfolios: change(data.portfolios),
    updatedAt: new Date().toISOString(),
  }))
}

export const changeTrades = (id: string, change: (trades: Trade[]) => Trade[]) =>
  changePortfolios((all) =>
    all.map((item) => (item.id === id ? { ...item, trades: change(item.trades) } : item)),
  )

export const newId = () => crypto.randomUUID()
