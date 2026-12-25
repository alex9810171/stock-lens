import type { Stock } from './stocks.ts'

/** 其他網站的同一檔股票，用來看新聞和即時報價 */
export function externalLinks({ code, market }: Pick<Stock, 'code' | 'market'>) {
  const id = encodeURIComponent(code)
  if (market === 'us') {
    // 股票類別的分隔符號，Yahoo 用減號
    const yahoo = encodeURIComponent(code.replace('.', '-'))
    return [
      { name: 'Yahoo Finance', url: `https://finance.yahoo.com/quote/${yahoo}` },
      { name: 'Google 財經', url: `https://www.google.com/finance?q=${id}` },
    ]
  }
  const isOtc = market === 'tpex'
  return [
    { name: 'Yahoo 股市', url: `https://tw.stock.yahoo.com/quote/${id}.${isOtc ? 'TWO' : 'TW'}` },
    { name: 'Google 財經', url: `https://www.google.com/finance/quote/${id}:${isOtc ? 'TWO' : 'TPE'}` },
    {
      name: 'Goodinfo',
      url: `https://goodinfo.tw/tw/StockDetail.asp?STOCK_ID=${id}`,
    },
  ]
}
