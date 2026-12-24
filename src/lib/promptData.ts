import type { PromptData } from './aiPrompt.ts'
import { monthsBefore } from './dates.ts'
import {
  fetchDailyPrices,
  fetchInstitutional,
  fetchMonthlyRevenue,
  fetchQuarterlyEps,
  fetchValuations,
} from './finmind.ts'
import { HISTORY_MONTHS } from './history.ts'

/** 查詢條件和畫面相同，所以已經載入的資料會直接使用，只有失敗的才會重新查詢 */
export async function loadPromptData(code: string, today: string): Promise<PromptData> {
  const load = <T>(
    fetcher: (code: string, startDate: string) => Promise<T[]>,
    months: number,
  ): Promise<T[] | null> => fetcher(code, monthsBefore(today, months)).catch(() => null)

  const [prices, valuations, revenue, eps, institutional] = await Promise.all([
    load(fetchDailyPrices, HISTORY_MONTHS.prices),
    load(fetchValuations, HISTORY_MONTHS.valuations),
    load(fetchMonthlyRevenue, HISTORY_MONTHS.revenue),
    load(fetchQuarterlyEps, HISTORY_MONTHS.eps),
    load(fetchInstitutional, HISTORY_MONTHS.institutional),
  ])
  return { prices, valuations, revenue, eps, institutional }
}
