/** 一天的融資融券餘額，單位是張 */
export interface MarginDay {
  date: string
  /** 融資餘額和增減 */
  margin: number
  marginChange: number
  /** 融券餘額和增減 */
  short: number
  shortChange: number
}

/** 券資比（%）：融券餘額除以融資餘額 */
export const shortRatio = ({ margin, short }: MarginDay): number | null =>
  margin > 0 ? (short / margin) * 100 : null
