import { lastYear, quarterIndex } from './fundamentals.ts'

/** 單季損益表的主要項目，單位是元。沒有這個項目的公司（例如金融業沒有毛利）是 null。 */
export interface IncomeStatement {
  /** 該季最後一天，例如 2026-09-30 */
  date: string
  revenue: number | null
  grossProfit: number | null
  operatingIncome: number | null
  preTaxIncome: number | null
  /** 稅後淨利，包含非控制權益 */
  netIncome: number | null
  /** 歸屬於母公司業主的淨利，計算 EPS 和 ROE 用這一項 */
  parentIncome: number | null
}

/** 某一季季底的資產負債表，單位是元 */
export interface BalanceSheet {
  date: string
  assets: number | null
  liabilities: number | null
  /** 歸屬於母公司業主的權益。沒有揭露時用權益總額 */
  equity: number | null
}

export interface FinancialQuarter extends IncomeStatement {
  /** 以下是百分比。缺少任何一項時是 null */
  grossMargin: number | null
  operatingMargin: number | null
  netMargin: number | null
  assets: number | null
  liabilities: number | null
  equity: number | null
  debtRatio: number | null
  /** 近四季淨利除以平均權益 */
  roe: number | null
}

const ratio = (part: number | null | undefined, whole: number | null | undefined) =>
  part == null || whole == null || whole <= 0 ? null : (part / whole) * 100

/** 歸屬母公司的淨利沒有單獨揭露時，用稅後淨利 */
export const ownIncome = ({ parentIncome, netIncome }: IncomeStatement) => parentIncome ?? netIncome

/** 合併損益表和資產負債表，並計算比率。資料要依日期排序，每季一筆 */
export function toFinancials(income: IncomeStatement[], sheets: BalanceSheet[]): FinancialQuarter[] {
  const byDate = new Map(sheets.map((sheet) => [sheet.date, sheet]))
  return income.map((row, index) => {
    const sheet = byDate.get(row.date)
    // 近四季要連續，否則合計會少算
    const recent = income.slice(Math.max(0, index - 3), index + 1)
    const isYear =
      recent.length === 4 && quarterIndex(row.date) - quarterIndex(recent[0]!.date) === 3
    const incomes = recent.map(ownIncome)
    const yearIncome =
      isYear && incomes.every((value) => value !== null)
        ? incomes.reduce<number>((sum, value) => sum + value!, 0)
        : null
    // 平均權益用這一季和去年同季，和近四季的期間相同
    const before = byDate.get(lastYear(row.date))?.equity
    const average =
      sheet?.equity != null && before != null ? (sheet.equity + before) / 2 : null
    return {
      ...row,
      grossMargin: ratio(row.grossProfit, row.revenue),
      operatingMargin: ratio(row.operatingIncome, row.revenue),
      netMargin: ratio(ownIncome(row), row.revenue),
      assets: sheet?.assets ?? null,
      liabilities: sheet?.liabilities ?? null,
      equity: sheet?.equity ?? null,
      debtRatio: ratio(sheet?.liabilities, sheet?.assets),
      roe: ratio(yearIncome, average),
    }
  })
}
