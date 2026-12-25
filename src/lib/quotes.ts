// 清單用的最新價和漲跌。台股先看每日累積的全市場檔案，一次就有所有股票；沒有的才逐檔查詢。
import { useEffect, useState } from 'react'
import { createCache } from './cache.ts'
import { monthsBefore, todayInTaipei } from './dates.ts'
import { loadPrices } from './market.ts'
import { changePercent } from './prices.ts'
import type { QuotesFile } from './siteFiles.ts'
import { USES_FINMIND } from './source.ts'

export interface Quote {
  date: string
  close: number
  /** 漲跌。除權息日等沒有參考價時是 null */
  change: number | null
  percent: number | null
}

const cached = createCache<QuotesFile>()
export const loadQuotesFile = () =>
  cached('quotes', async () => {
    const response = await fetch(`${import.meta.env.BASE_URL}data/quotes.json`)
    if (!response.ok || !response.headers.get('Content-Type')?.includes('json')) return {}
    return response.json()
  })

const toQuote = ({ date, close, change }: Omit<Quote, 'percent'>): Quote => ({
  date,
  close,
  change,
  percent: changePercent({ close, change }),
})

/** 沒有股價資料時是 null */
export async function loadQuote(code: string): Promise<Quote | null> {
  const saved = (await loadQuotesFile().catch((): QuotesFile => ({})))[code]
  if (saved) return toQuote({ date: saved[0], close: saved[1], change: saved[2] })
  if (!USES_FINMIND) return null
  const loaded = await loadPrices(code, monthsBefore(todayInTaipei(), 1), true).catch(() => null)
  const latest = loaded?.rows.at(-1)
  return latest ? toQuote(latest) : null
}

/** 逐檔載入，先回來的先顯示。還沒回來的代號不在結果裡 */
export function useQuotes(codes: string[]): Map<string, Quote | null> {
  const [quotes, setQuotes] = useState(new Map<string, Quote | null>())
  const key = codes.join(',')
  useEffect(() => {
    let current = true
    for (const code of key ? key.split(',') : []) {
      void loadQuote(code).then((quote) => {
        if (current) setQuotes((known) => new Map(known).set(code, quote))
      })
    }
    return () => {
      current = false
    }
  }, [key])
  return quotes
}
