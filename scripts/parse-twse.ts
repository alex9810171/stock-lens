// 證交所和櫃買中心個股資料的欄位名稱和格式都集中在這裡。
// 同一份資料的 CSV 使用中文欄名，OpenAPI 的 JSON 有些使用英文欄名，兩個機構的欄名也不同，全部都接受。
import type {
  EpsCells,
  InstitutionalCells,
  PriceCells,
  RevenueCells,
  ValuationCells,
} from '../src/lib/stockFile.ts'

export type SourceRow = Record<string, unknown>
/** 一檔股票的一筆資料：代號，後面接各欄數值 */
export type StockRow<Cells extends readonly unknown[]> = [code: string, ...cells: Cells]

/** 某一天、某個月或某一季的所有股票 */
export interface Table<Cells extends readonly unknown[]> {
  /** 2026-12-24、2026-11 或 2026Q3 */
  period: string
  rows: StockRow<Cells>[]
}

/** 日期轉成 YYYY-MM-DD。證交所有民國年（1151223）和西元年（20261223）兩種寫法。 */
export function toIsoDate(text: string): string {
  const match = /^(\d{2,4})(\d{2})(\d{2})$/.exec(text)
  if (!match) throw new Error(`無法辨識的日期：${text}`)
  const [, year, month, day] = match as unknown as [string, string, string, string]
  return `${year.length === 4 ? year : Number(year) + 1911}-${month}-${day}`
}

export function textOf(row: SourceRow, ...names: string[]): string {
  const name = names.find((candidate) => candidate in row)
  if (name === undefined) throw new Error(`找不到欄位「${names[0]}」，證交所可能改了格式`)
  return String(row[name]).trim()
}

/** 留空、「--」、「N/A」或「尚未公告」代表沒有數值 */
export function numberOf(row: SourceRow, ...names: string[]): number | null {
  const text = textOf(row, ...names).replaceAll(',', '')
  if (text === '' || text === 'N/A' || text === '尚未公告' || /^-+$/.test(text)) return null
  const value = Number(text)
  if (!Number.isFinite(value)) throw new Error(`「${names[0]}」不是數字：${text}`)
  return value
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
export const sortByCode = <Row extends readonly [string, ...unknown[]]>(rows: Row[]): Row[] =>
  rows.toSorted(([a], [b]) => compareText(a, b))

export const codeOf = (row: SourceRow) =>
  textOf(row, '證券代號', '公司代號', '股票代號', '代號', 'Code', 'SecuritiesCompanyCode')

const dateOf = (row: SourceRow) => textOf(row, '日期', '資料日期', 'Date')

/** 以資料裡的日期為準。同一份資料出現不同日期時不採用。 */
function parseDaily<Cells extends readonly unknown[]>(
  rows: SourceRow[],
  cellsOf: (row: SourceRow) => Cells,
): Table<Cells> {
  const dates = new Set(rows.map(dateOf))
  if (dates.size !== 1) throw new Error(`資料應該只有一個日期，實際有 ${dates.size} 個`)
  return {
    period: toIsoDate([...dates][0]!),
    rows: sortByCode(rows.map((row): StockRow<Cells> => [codeOf(row), ...cellsOf(row)])),
  }
}

/** 櫃買中心在除權息日不提供漲跌，只寫「除息」。和證交所一樣記成 0，由程式判斷 */
function changeOf(row: SourceRow): number {
  const names = ['漲跌價差', '漲跌', 'Change']
  return textOf(row, ...names).startsWith('除') ? 0 : (numberOf(row, ...names) ?? 0)
}

/** 成交金額，只用在排行。來源沒有這一欄時省略 */
function amountOf(row: SourceRow): [amount?: number] {
  const names = ['成交金額', 'TradeValue', 'TransactionAmount']
  return names.some((name) => name in row) ? [numberOf(row, ...names) ?? 0] : []
}

export const parsePrices = (rows: SourceRow[]): Table<PriceCells> =>
  parseDaily(rows, (row) => [
    numberOf(row, '開盤價', '開盤', 'OpeningPrice', 'Open'),
    numberOf(row, '最高價', '最高', 'HighestPrice', 'High'),
    numberOf(row, '最低價', '最低', 'LowestPrice', 'Low'),
    numberOf(row, '收盤價', '收盤', 'ClosingPrice', 'Close'),
    numberOf(row, '成交股數', 'TradeVolume', 'TradingShares') ?? 0,
    changeOf(row),
    ...amountOf(row),
  ])

export const parseValuations = (rows: SourceRow[]): Table<ValuationCells> =>
  parseDaily(rows, (row) => [
    numberOf(row, '本益比', 'PEratio', 'PriceEarningRatio'),
    numberOf(row, '股價淨值比', 'PBratio', 'PriceBookRatio'),
    numberOf(row, '殖利率(%)', '殖利率', 'DividendYield', 'YieldRatio') ?? 0,
  ])

/** 上櫃股票的三大法人買賣超。外資包含外資自營商 */
export const parseInstitutional = (rows: SourceRow[]): Table<InstitutionalCells> =>
  parseDaily(rows, (row) => [
    numberOf(
      row,
      '外資及陸資買賣超股數',
      'ForeignInvestorsInclude MainlandAreaInvestors-Difference',
    ) ?? 0,
    numberOf(row, '投信買賣超股數', 'SecuritiesInvestmentTrustCompanies-Difference') ?? 0,
    numberOf(row, '自營商買賣超股數', 'Dealers-Difference') ?? 0,
  ])

function groupByPeriod<Cells extends readonly unknown[]>(
  entries: [period: string, row: StockRow<Cells>][],
): Table<Cells>[] {
  const tables = Map.groupBy(entries, ([period]) => period)
  return [...tables]
    .map(([period, list]) => ({ period, rows: sortByCode(list.map(([, row]) => row)) }))
    .sort((a, b) => compareText(a.period, b.period))
}

const previousMonth = (month: string) => {
  const [year, index] = month.split('-').map(Number) as [number, number]
  return index === 1 ? `${year - 1}-12` : `${year}-${String(index - 1).padStart(2, '0')}`
}

/**
 * 月營收，單位是千元。每家公司公布的時間不同，所以同一份資料可能包含兩個月份。
 * previous 是資料附帶的上月營收，只用來補還沒有存到的月份。
 */
export function parseRevenue(rows: SourceRow[]) {
  const current: [string, StockRow<RevenueCells>][] = []
  const previous: [string, StockRow<RevenueCells>][] = []
  for (const row of rows) {
    const month = toIsoDate(`${textOf(row, '資料年月')}01`).slice(0, 7)
    const code = codeOf(row)
    const revenue = numberOf(row, '營業收入-當月營收')
    const lastMonth = numberOf(row, '營業收入-上月營收')
    if (revenue !== null) {
      current.push([month, [code, revenue, numberOf(row, '營業收入-去年當月營收')]])
    }
    if (lastMonth !== null) previous.push([previousMonth(month), [code, lastMonth, null]])
  }
  return { current: groupByPeriod(current), previous: groupByPeriod(previous) }
}

/** EPS，從年初累計到該季，不是單季 */
export function parseEps(rows: SourceRow[]): Table<EpsCells>[] {
  const entries: [string, StockRow<EpsCells>][] = []
  for (const row of rows) {
    const eps = numberOf(row, '基本每股盈餘(元)', '基本每股盈餘')
    const quarter = `${Number(textOf(row, '年度', 'Year')) + 1911}Q${textOf(row, '季別')}`
    if (!/^\d{4}Q[1-4]$/.test(quarter)) throw new Error(`無法辨識的季度：${quarter}`)
    if (eps !== null) entries.push([quarter, [codeOf(row), eps]])
  }
  return groupByPeriod(entries)
}

/** 把每日成交資料整理成搜尋用的清單 */
export function parseStockList(rows: SourceRow[]) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('證交所沒有回傳資料')
  const stocks = rows.map((row): [string, string] => [
    codeOf(row),
    textOf(row, '證券名稱', 'Name', 'CompanyName'),
  ])
  return { date: toIsoDate(dateOf(rows[0]!)), stocks: sortByCode(stocks) }
}

/** 公司基本資料裡的產業代碼。只取代號和產業，不保存其他欄位 */
export const parseIndustries = (rows: SourceRow[]) =>
  new Map(rows.map((row) => [codeOf(row), textOf(row, '產業別', 'SecuritiesIndustryCode')]))
