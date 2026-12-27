import { useMemo, useState } from 'react'
import { withAdjustedCloses } from './dividends.ts'
import { HISTORY_MONTHS } from './history.ts'
import {
  loadDividends,
  loadEps,
  loadFinancials,
  loadInstitutional,
  loadMargin,
  loadPrices,
  loadRevenue,
  loadSplits,
  loadValuations,
} from './market.ts'
import type { DailyPrice } from './prices.ts'
import { USES_FINMIND } from './source.ts'
import { viewsFor, type ViewId } from './route.ts'
import type { Stock } from './stocks.ts'
import { useStockData, type StockSource } from './useStockData.ts'

/**
 * 載入一檔股票的資料，讓選單、各個視窗和 AI 欄共用。
 * 為了節省 FinMind 的查詢次數，走勢圖用不到的歷史資料，等點進該功能才查詢。
 */
export function useStock(stock: Stock, view: ViewId) {
  const { code } = stock
  const views = viewsFor(stock).map(({ id }) => id)
  const has = (id: ViewId) => views.includes(id)
  // 點過的功能要記住，切換回來時才不會重新載入
  const [opened, setOpened] = useState<ViewId[]>([view])
  if (!opened.includes(view)) setOpened([...opened, view])
  const isOpened = (id: ViewId) => id === view || opened.includes(id)

  // 美股的股價已經附上還原價。台股要用除權息和分割紀錄計算，載入失敗時仍然顯示原價
  const isTw = stock.market !== 'us'
  const rawPrices = useStockData(loadPrices, code, HISTORY_MONTHS.prices, true)
  const dividends = useStockData(loadDividends, code, HISTORY_MONTHS.prices, true, USES_FINMIND)
  const splits = useStockData(loadSplits, code, HISTORY_MONTHS.prices, true, USES_FINMIND && isTw)
  const prices = useMemo((): StockSource<DailyPrice[]> => {
    const { state } = rawPrices
    if (!USES_FINMIND || !isTw || state.status !== 'ready') return rawPrices
    if (dividends.state.status !== 'ready' || splits.state.status !== 'ready') return rawPrices
    const data = withAdjustedCloses(state.data, dividends.state.data, splits.state.data)
    return { ...rawPrices, state: { ...state, data } }
  }, [rawPrices.state, dividends.state, splits.state, isTw])

  return {
    prices,
    dividends,
    valuations: useStockData(
      loadValuations,
      code,
      HISTORY_MONTHS.valuations,
      isOpened('valuation'),
      has('valuation') && (isTw || isOpened('valuation')),
    ),
    revenue: useStockData(
      loadRevenue,
      code,
      HISTORY_MONTHS.revenue,
      isOpened('revenue'),
      has('revenue'),
    ),
    // 走勢圖下方的近四季 EPS 需要完整的季度，累積的資料還不夠
    // 美股每天只能查 25 次，點開才查詢
    eps: useStockData(loadEps, code, HISTORY_MONTHS.eps, true, has('eps') && (isTw || isOpened('eps'))),
    institutional: useStockData(
      loadInstitutional,
      code,
      HISTORY_MONTHS.institutional,
      isOpened('institutional'),
      has('institutional'),
    ),
    // 這兩項只有點開才查詢
    margin: useStockData(loadMargin, code, HISTORY_MONTHS.margin, true, isOpened('margin') && has('margin')),
    financials: useStockData(
      loadFinancials,
      code,
      HISTORY_MONTHS.statements,
      true,
      isOpened('financials') && has('financials'),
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
