// ETF 的淨值、費用和持股。本機資料服務和畫面共用這裡的格式。

/** 占基金資產的百分比。總費用率是交易成本加上其他三項 */
export interface EtfFees {
  year: number
  manage: number
  custody: number
  other: number
  trading: number
  total: number
}

export interface EtfHolding {
  /** 標的種類，例如「國內上市」 */
  kind: string
  code: string
  name: string
  percent: number
}

export interface EtfNav {
  /** 淨值的日期 */
  date: string
  nav: number
  previous: number | null
  currency: string
  /** 投資國外：淨值用當地收盤價計算，和台股收盤有時差 */
  isForeign: boolean
  /** 只有上市的 ETF 才有 */
  info: { index: string; started: string; units: number } | null
}

export interface EtfDetails {
  fees: EtfFees | null
  holdings: { month: string; rows: EtfHolding[] } | null
}

/** 鍵是代號 */
export type EtfTable = Record<
  string,
  [date: string, nav: number, fee: number | null, isForeign: boolean]
>

/** 折溢價（%）：市價比淨值高是溢價，低是折價。兩個數字要是同一天的 */
export const premiumOf = (close: number, nav: number): number => (close / nav - 1) * 100

/**
 * 淨值那一天的收盤價算出的折溢價。那天沒有收盤價時是 null。
 * 投資國外的 ETF 不計算：台股收盤時，當天的美股還沒開盤，差距大多是之後的漲跌，不是折溢價。
 */
export function premiumOn(
  prices: { date: string; close: number }[],
  { date, nav, isForeign }: Pick<EtfNav, 'date' | 'nav' | 'isForeign'>,
): number | null {
  if (isForeign) return null
  const price = prices.findLast((item) => item.date === date)
  return price ? premiumOf(price.close, nav) : null
}
