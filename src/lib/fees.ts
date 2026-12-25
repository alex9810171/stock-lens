// 台股的手續費和證券交易稅。每一筆都只是預設值，使用者可以改成對帳單上的數字。
import { currencyOf, isTwEtf } from './markets.ts'

export interface FeeSettings {
  /** 手續費折扣，0.6 代表 6 折，1 代表沒有折扣 */
  discount: number
  /** 每筆最低手續費（元） */
  minimum: number
}

export const DEFAULT_FEES: FeeSettings = { discount: 1, minimum: 20 }

/** 證券商手續費率的上限，千分之 1.425 */
const BROKER_RATE = 0.001425

/** 證券交易稅條例第 2 條：股票千分之 3，受益憑證（ETF）千分之 1，只向賣方課徵 */
const STOCK_TAX = 0.003
const ETF_TAX = 0.001
/** 第 2 條之 1：債券 ETF 停徵到民國 115 年底，槓桿型和反向型除外。延長的話要更新這個日期 */
const BOND_ETF_EXEMPT_UNTIL = '2026-12-31'
/** 債券 ETF 的代號以 B 結尾 */
const isBondEtf = (code: string) => isTwEtf(code) && code.endsWith('B')

export function taxRate(code: string, date: string): number {
  if (!isTwEtf(code)) return STOCK_TAX
  return isBondEtf(code) && date <= BOND_ETF_EXEMPT_UNTIL ? 0 : ETF_TAX
}

/** 手續費和稅都捨去到元。美股各家券商不同，預設是 0，由使用者填寫 */
export function estimateFees(
  { code, date, kind, amount }: { code: string; date: string; kind: 'buy' | 'sell'; amount: number },
  { discount, minimum }: FeeSettings,
): { fee: number; tax: number } {
  if (currencyOf(code) !== 'TWD' || !(amount > 0)) return { fee: 0, tax: 0 }
  // 先四捨五入到小數 6 位，避免 28.499999 這類誤差少算 1 元
  const floor = (value: number) => Math.floor(Number(value.toFixed(6)))
  return {
    fee: Math.max(floor(amount * BROKER_RATE * discount), minimum),
    tax: kind === 'sell' ? floor(amount * taxRate(code, date)) : 0,
  }
}
