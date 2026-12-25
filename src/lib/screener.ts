// 選股：用開放資料的本益比、淨值比、殖利率、營收年增率和 EPS 篩選台股
import type { ScreenerFile } from './siteFiles.ts'
import type { Stock } from './stocks.ts'

export type FieldId = 'per' | 'pbr' | 'yield' | 'growth' | 'eps'

export const FIELDS: { id: FieldId; label: string; unit: string }[] = [
  { id: 'per', label: '本益比', unit: '倍' },
  { id: 'pbr', label: '股價淨值比', unit: '倍' },
  { id: 'yield', label: '殖利率', unit: '%' },
  { id: 'growth', label: '月營收年增率', unit: '%' },
  { id: 'eps', label: '今年累計 EPS', unit: '元' },
]

export interface Range {
  min: number | null
  max: number | null
}

export interface Filters {
  market: 'all' | 'twse' | 'tpex'
  /** 空字串代表全部產業 */
  industry: string
  ranges: Record<FieldId, Range>
}

const EMPTY: Range = { min: null, max: null }

export const NO_FILTERS: Filters = {
  market: 'all',
  industry: '',
  ranges: { per: EMPTY, pbr: EMPTY, yield: EMPTY, growth: EMPTY, eps: EMPTY },
}

export interface ScreenedStock extends Record<FieldId, number | null> {
  stock: Stock
}

/** 合併名稱和數字。清單裡沒有的股票（例如已經下市）略過 */
export const toScreened = (
  { rows }: ScreenerFile,
  find: (code: string) => Stock | undefined,
): ScreenedStock[] =>
  Object.entries(rows).flatMap(([code, [per, pbr, dividendYield, growth, eps]]) => {
    const stock = find(code)
    return stock ? [{ stock, per, pbr, yield: dividendYield, growth, eps }] : []
  })

/** 有設定範圍的項目必須有數值。例如虧損的公司沒有本益比，設定本益比上限時不會出現 */
const isInRange = (value: number | null, { min, max }: Range) =>
  (min === null && max === null) ||
  (value !== null && (min === null || value >= min) && (max === null || value <= max))

export const screen = (stocks: ScreenedStock[], { market, industry, ranges }: Filters) =>
  stocks.filter(
    (item) =>
      (market === 'all' || item.stock.market === market) &&
      (industry === '' || item.stock.industry === industry) &&
      FIELDS.every(({ id }) => isInRange(item[id], ranges[id])),
  )

/** 沒有數值的一律排最後 */
export const sortBy = (stocks: ScreenedStock[], id: FieldId, descending: boolean) =>
  stocks.toSorted((a, b) => {
    const [first, second] = [a[id], b[id]]
    if (first === null || second === null) return (first === null ? 1 : 0) - (second === null ? 1 : 0)
    return descending ? second - first : first - second
  })
