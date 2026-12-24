import type { PromptData } from './aiPrompt.ts'
import { monthsBefore } from './dates.ts'
import { HISTORY_MONTHS } from './history.ts'
import {
  loadEps,
  loadInstitutional,
  loadPrices,
  loadRevenue,
  loadValuations,
  type Loader,
} from './market.ts'
import { USES_FINMIND } from './source.ts'

/** 查詢條件和畫面相同，所以已經載入的資料會直接使用，只查詢還沒載入或失敗的項目 */
export async function loadPromptData(code: string, today: string): Promise<PromptData> {
  const load = async <T>(loader: Loader<T>, months: number): Promise<T[] | null> => {
    const loaded = await loader(code, monthsBefore(today, months), true).catch(() => null)
    return loaded && loaded.rows
  }

  const [prices, valuations, revenue, eps, institutional] = await Promise.all([
    load(loadPrices, HISTORY_MONTHS.prices),
    load(loadValuations, HISTORY_MONTHS.valuations),
    load(loadRevenue, HISTORY_MONTHS.revenue),
    load(loadEps, HISTORY_MONTHS.eps),
    USES_FINMIND ? load(loadInstitutional, HISTORY_MONTHS.institutional) : undefined,
  ])
  return { prices, valuations, revenue, eps, institutional }
}
