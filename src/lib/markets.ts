/** 上市、上櫃、美股 */
export type Market = 'twse' | 'tpex' | 'us'
export type Currency = 'TWD' | 'USD'
export type StockKind = 'stock' | 'etf'

/** 搜尋結果和標題旁的市場名稱 */
export const MARKET_NAMES: Record<Market, string> = { twse: '上市', tpex: '上櫃', us: '美股' }

/** 台股代號以數字開頭，美股以英文字母開頭（指數是 ^），兩邊不會重複，所以網址不必另外標示市場 */
export const isUsCode = (code: string) => /^[A-Z^]/.test(code)

/** 台股 ETF 的代號以 00 開頭 */
export const isTwEtf = (code: string) => code.startsWith('00')

export const currencyOf = (code: string): Currency => (isUsCode(code) ? 'USD' : 'TWD')

/** 接在數字後面的單位 */
export const CURRENCY_UNITS: Record<Currency, string> = { TWD: '元', USD: '美元' }
export const CURRENCY_NAMES: Record<Currency, string> = { TWD: '新台幣', USD: '美元' }

export const unitOf = (code: string) => CURRENCY_UNITS[currencyOf(code)]

/** 交易單位：台股 1 張是 1000 股，美股以股計算 */
export const lotSizeOf = (code: string) => (isUsCode(code) ? 1 : 1000)
