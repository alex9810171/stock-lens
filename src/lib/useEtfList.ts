import { useEffect, useMemo, useState } from 'react'
import { createCache } from './cache.ts'
import type { Directory } from './directory.ts'
import { isTwEtf, isUsCode } from './markets.ts'
import { changePercent } from './prices.ts'
import { loadQuotesFile } from './quotes.ts'
import type { QuotesFile } from './siteFiles.ts'
import { IS_LOCAL } from './source.ts'
import { US_ETFS } from './usEtfs.ts'

/** 美股 ETF 每檔要查詢 1 次，一開始只載入最常比較的幾檔，其他的勾選後才載入 */
const FIRST_US = ['VOO', 'QQQ', 'VTI', 'VT', 'SCHD', 'VYM', 'SOXX', 'TLT', 'GLD']

/** 台股 ETF 每檔要讀取整份歷史。只載入成交金額較大的，其他的勾選後才載入，手機也不會太慢 */
const FIRST_TW = 40

/** 圖表最長看 1 年，60 日均線需要再多 3 個月，多留 1 個月給連假 */
export const ETF_MONTHS = 16

interface Saved {
  tw: string[]
  us: string[]
}

const cached = createCache<[Saved, QuotesFile]>(60_000)
const loadLists = () =>
  cached('lists', async () => {
    const quotes = await loadQuotesFile().catch((): QuotesFile => ({}))
    // 公開版沒有存檔，列出全部的台股 ETF
    if (!IS_LOCAL) return [{ tw: Object.keys(quotes), us: [] }, quotes]
    const response = await fetch('/api/saved')
    const saved: Saved = response.ok ? await response.json() : { tw: [], us: [] }
    return [saved, quotes]
  })

export interface EtfListItem {
  code: string
  name: string
  market: 'tw' | 'us'
  /** 會列在表格裡。其他的只能勾選 */
  loaded: boolean
  /** 台股最新的收盤價和漲跌幅，不必查詢就有 */
  quote?: { close: number; percent: number | null }
}

/**
 * 可以比較的 ETF：台股依成交金額排序，後面接美股。
 * 公開版的訪客每小時只能查詢 300 次，所以只載入勾選的。
 */
export function useEtfList({ find }: Directory, selected: (string | null)[]): EtfListItem[] {
  const [lists, setLists] = useState<[Saved, QuotesFile] | null>(null)
  useEffect(() => {
    let current = true
    loadLists()
      .then((loaded) => current && setLists(loaded))
      .catch(() => current && setLists([{ tw: [], us: [] }, {}]))
    return () => {
      current = false
    }
  }, [])

  const key = selected.join()
  return useMemo(() => {
    if (!lists) return []
    const [saved, quotes] = lists
    const chosen = selected.filter((code) => code !== null)
    const amountOf = (code: string) => quotes[code]?.[4] ?? 0
    const quoteOf = (code: string) => {
      const [, close, change] = quotes[code] ?? []
      return close === undefined || change === undefined
        ? undefined
        : { close, percent: changePercent({ close, change }) }
    }
    const tw = [...new Set([...saved.tw, ...chosen])]
      .filter((code) => !isUsCode(code) && isTwEtf(code))
      .sort((a, b) => amountOf(b) - amountOf(a))
      .map((code, order) => ({
        code,
        name: find(code)?.name ?? code,
        market: 'tw' as const,
        loaded: (IS_LOCAL && order < FIRST_TW) || chosen.includes(code),
        quote: quoteOf(code),
      }))
    const ready = new Set([...(IS_LOCAL ? FIRST_US : []), ...saved.us, ...chosen])
    const names = new Map(US_ETFS)
    for (const code of chosen) if (isUsCode(code) && !names.has(code)) names.set(code, find(code)?.name ?? code)
    const us = [...names].map(([code, name]) => ({
      code,
      name,
      market: 'us' as const,
      loaded: ready.has(code),
    }))
    return [...tw, ...us]
  }, [lists, key, find])
}
