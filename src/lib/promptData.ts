import type { PromptData } from './aiPrompt.ts'
import { monthsBefore } from './dates.ts'
import { HISTORY_MONTHS } from './history.ts'
import { loadEtfTextModule } from './localOnly.ts'
import {
  loadDividends,
  loadEps,
  loadFinancials,
  loadInstitutional,
  loadMargin,
  loadPrices,
  loadRevenue,
  loadValuations,
  type Loader,
} from './market.ts'
import { viewsFor, type ViewId } from './route.ts'
import type { Stock } from './stocks.ts'

/**
 * 查詢條件和畫面相同，所以已經載入的資料會直接使用，只查詢還沒載入或失敗的項目。
 * 融資融券、財報和 ETF 資料比較少用到，正在看那個分頁時才附上，節省查詢次數。
 */
export async function loadPromptData(
  stock: Stock,
  view: ViewId,
  today: string,
): Promise<PromptData> {
  const views = viewsFor(stock).map(({ id }) => id)
  const load = async <T>(loader: Loader<T>, months: number): Promise<T[] | null> => {
    const loaded = await loader(stock.code, monthsBefore(today, months), true).catch(() => null)
    return loaded && loaded.rows
  }
  const loadIf = async <T>(wanted: boolean, loader: Loader<T>, months: number) =>
    wanted ? load(loader, months) : undefined
  const has = (id: ViewId) => views.includes(id)

  const [prices, valuations, revenue, eps, institutional, dividends, margin, financials] =
    await Promise.all([
      load(loadPrices, HISTORY_MONTHS.prices),
      loadIf(has('valuation'), loadValuations, HISTORY_MONTHS.valuations),
      loadIf(has('revenue'), loadRevenue, HISTORY_MONTHS.revenue),
      loadIf(has('eps'), loadEps, HISTORY_MONTHS.eps),
      loadIf(has('institutional'), loadInstitutional, HISTORY_MONTHS.institutional),
      loadIf(has('dividends'), loadDividends, HISTORY_MONTHS.prices),
      loadIf(view === 'margin' && has('margin'), loadMargin, HISTORY_MONTHS.margin),
      loadIf(view === 'financials' && has('financials'), loadFinancials, HISTORY_MONTHS.statements),
    ])
  const profile =
    view === 'profile' && has('profile')
      ? await loadEtfTextModule()
          .then(({ loadEtfText }) => loadEtfText(stock.code, prices ?? []))
          .catch(() => null)
      : undefined
  return { prices, valuations, revenue, eps, institutional, dividends, margin, financials, profile }
}
