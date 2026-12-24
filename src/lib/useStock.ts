import { useState } from 'react'
import { HISTORY_MONTHS } from './history.ts'
import {
  loadEps,
  loadInstitutional,
  loadPrices,
  loadRevenue,
  loadValuations,
} from './market.ts'
import type { ViewId } from './route.ts'
import { useStockData, type StockSource } from './useStockData.ts'

/**
 * 載入一檔股票的資料，讓選單、各個視窗和 AI 欄共用。
 * 為了節省 FinMind 的查詢次數，走勢圖用不到的歷史資料，等點進該功能才查詢。
 */
export function useStock(code: string, view: ViewId) {
  // 點過的功能要記住，切換回來時才不會重新載入
  const [opened, setOpened] = useState<ViewId[]>([view])
  if (!opened.includes(view)) setOpened([...opened, view])
  const isOpened = (id: ViewId) => id === view || opened.includes(id)

  return {
    prices: useStockData(loadPrices, code, HISTORY_MONTHS.prices, true),
    valuations: useStockData(
      loadValuations,
      code,
      HISTORY_MONTHS.valuations,
      isOpened('valuation'),
    ),
    revenue: useStockData(loadRevenue, code, HISTORY_MONTHS.revenue, isOpened('revenue')),
    // 走勢圖下方的近四季 EPS 需要完整的季度，累積的資料還不夠
    eps: useStockData(loadEps, code, HISTORY_MONTHS.eps, true),
    institutional: useStockData(
      loadInstitutional,
      code,
      HISTORY_MONTHS.institutional,
      isOpened('institutional'),
    ),
  }
}

export type StockSources = ReturnType<typeof useStock>

/** 取出要顯示的摘要數字。載入中是「…」，沒有資料或載入失敗是「—」。 */
export function describe<T>(
  { state }: StockSource<T[]>,
  format: (rows: T[], latest: T) => string,
  idleText = '—',
): string {
  if (state.status === 'loading') return '…'
  if (state.status === 'idle') return idleText
  const latest = state.status === 'ready' ? state.data.at(-1) : undefined
  return state.status === 'ready' && latest !== undefined ? format(state.data, latest) : '—'
}
