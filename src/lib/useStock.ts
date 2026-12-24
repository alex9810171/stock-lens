import {
  fetchDailyPrices,
  fetchInstitutional,
  fetchMonthlyRevenue,
  fetchQuarterlyEps,
  fetchValuations,
} from './finmind.ts'
import { HISTORY_MONTHS } from './history.ts'
import { useStockData, type StockSource } from './useStockData.ts'

/** 載入一檔股票的所有資料，讓選單、各個視窗和 AI 欄共用 */
export function useStock(code: string) {
  return {
    prices: useStockData(fetchDailyPrices, code, HISTORY_MONTHS.prices),
    valuations: useStockData(fetchValuations, code, HISTORY_MONTHS.valuations),
    revenue: useStockData(fetchMonthlyRevenue, code, HISTORY_MONTHS.revenue),
    eps: useStockData(fetchQuarterlyEps, code, HISTORY_MONTHS.eps),
    institutional: useStockData(fetchInstitutional, code, HISTORY_MONTHS.institutional),
  }
}

export type StockSources = ReturnType<typeof useStock>

/** 取出要顯示的摘要數字。載入中是「…」，沒有資料或載入失敗是「—」。 */
export function describe<T>(
  { state }: StockSource<T[]>,
  format: (rows: T[], latest: T) => string,
): string {
  if (state.status === 'loading') return '…'
  const latest = state.status === 'ready' ? state.data.at(-1) : undefined
  return state.status === 'ready' && latest !== undefined ? format(state.data, latest) : '—'
}
