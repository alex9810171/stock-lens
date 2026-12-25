// 「ETF 資料」分頁的內容，整理成給 AI 的文字。只在本機版使用。
import { premiumOn, type EtfDetails, type EtfNav } from './etfFacts.ts'
import { formatGrowth, formatMoney, formatPercent, formatPrice } from './format.ts'
import { requestLocalApi } from './localApi.ts'
import { isUsCode } from './markets.ts'
import type { DailyPrice } from './prices.ts'
import { fetchEtfProfile } from './usFundamentals.ts'

const listOf = (rows: { code: string; name: string; percent: number }[]) =>
  rows.map(({ code, name, percent }) => `${name}${code && `（${code}）`} ${formatPercent(percent)}`).join('、')

export function describeTwEtf(facts: EtfNav, { fees, holdings }: EtfDetails, prices: DailyPrice[]): string[] {
  const { date, nav, isForeign, info } = facts
  const premium = isForeign
    ? '投資國外，和台股收盤有時差，所以沒有計算折溢價'
    : `同一天收盤價的折溢價 ${formatGrowth(premiumOn(prices, facts))}，正數是溢價`
  return [
    `淨值：${formatPrice(nav)}（${date}），${premium}`,
    ...(info ? [`追蹤指數：${info.index}`, `上市日期：${info.started}`] : []),
    ...(fees
      ? [
          `${fees.year} 年總費用率 ${formatPercent(fees.total)}，其中經理費 ${formatPercent(fees.manage)}、保管費 ${formatPercent(fees.custody)}、其他 ${formatPercent(fees.other)}、交易成本 ${formatPercent(fees.trading)}`,
        ]
      : []),
    ...(holdings ? [`${holdings.month} 月底前十大持股：${listOf(holdings.rows)}`] : []),
  ]
}

export async function loadEtfText(code: string, prices: DailyPrice[]): Promise<string[]> {
  if (!isUsCode(code)) {
    const [nav, details] = await Promise.all([
      requestLocalApi<EtfNav>(`etf?code=${code}`),
      requestLocalApi<EtfDetails>(`etf-details?code=${code}`),
    ])
    return describeTwEtf(nav, details, prices)
  }
  const { fee, assets, started, holdings, sectors } = await fetchEtfProfile(code)
  return [
    ...(fee === null ? [] : [`每年費用率：${formatPercent(fee)}`]),
    ...(assets === null ? [] : [`基金規模：${formatMoney(assets)}美元`]),
    ...(started ? [`成立日期：${started}`] : []),
    `前十大持股：${listOf(holdings.slice(0, 10))}`,
    `產業分布：${sectors.map(({ name, percent }) => `${name} ${formatPercent(percent)}`).join('、')}`,
  ]
}
