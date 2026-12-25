// 大盤指數、類股指數和除權息預告的欄位格式
import type { IndexCells, SectorChange, UpcomingDividend } from '../src/lib/siteFiles.ts'
import { codeOf, numberOf, textOf, toIsoDate, type SourceRow, type Table } from './parse-twse.ts'

/** 本月以來每天的大盤指數。來源每天都會提供當月全部，所以漏掉幾天也能補上 */
export function parseIndex(rows: SourceRow[]): Table<number[]>[] {
  const days = rows.map((row): IndexCells => {
    const values = [
      numberOf(row, '開盤指數', '開市', 'OpeningIndex', 'Open'),
      numberOf(row, '最高指數', '最高價', 'HighestIndex', 'High'),
      numberOf(row, '最低指數', '最低價', 'LowestIndex', 'Low'),
      numberOf(row, '收盤指數', '收市', 'ClosingIndex', 'Close'),
    ]
    if (values.some((value) => value === null)) throw new Error('大盤指數缺少數值')
    const [open, high, low, close] = values as [number, number, number, number]
    return [toIsoDate(textOf(row, '日期', '資料日期', 'Date')), open, high, low, close]
  })
  return [...Map.groupBy(days, ([date]) => date.slice(0, 7))].map(([period, list]) => ({
    period,
    rows: list,
  }))
}

/** 只留產業的類股指數，例如「半導體類指數」。主題指數和報酬指數不列 */
export function parseSectors(rows: SourceRow[]): { date: string; rows: SectorChange[] } {
  const sectors = rows.flatMap((row): SectorChange[] => {
    const name = /^(.+)類指數$/.exec(textOf(row, '指數/報酬指數', '指數'))?.[1]
    const close = numberOf(row, '收盤指數')
    // 水泥窯製、塑膠化工和機電是舊的合併分類，和其他類股重複
    if (!name || close === null || ['水泥窯製', '塑膠化工', '機電'].includes(name)) return []
    const size = numberOf(row, '漲跌百分比(%)', '漲跌百分比') ?? 0
    const isDown = textOf(row, '漲跌(+/-)', '漲跌') === '-'
    return [{ name, close, percent: isDown && size > 0 ? -size : size }]
  })
  if (sectors.length < 20) throw new Error(`只有 ${sectors.length} 個類股指數，資料可能不完整`)
  return { date: toIsoDate(textOf(rows[0]!, '日期')), rows: sectors }
}

/** 數值是 0 代表沒有這一項 */
const positive = (value: number | null) => (value !== null && value > 0 ? value : null)

export const parseUpcoming = (rows: SourceRow[]): UpcomingDividend[] =>
  rows.map((row) => ({
    code: codeOf(row),
    name: textOf(row, '名稱', 'Name', 'CompanyName'),
    date: toIsoDate(textOf(row, '除權息日期', 'Date', 'ExRrightsExDividendDate')),
    kind: textOf(row, '除權息', 'Exdividend', 'ExRrightsExDividend')
      .replace(/^除/, '')
      .replace('息權', '權息') as UpcomingDividend['kind'],
    cash: positive(numberOf(row, '現金股利', 'CashDividend')),
    stock: positive(numberOf(row, '無償配股率', '每股無償配股率', 'StockDividendRatio')),
    rights: positive(numberOf(row, '現金增資配股率', 'SubscriptionRatio')),
  }))
