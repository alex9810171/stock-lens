import { useEffect, useMemo, useState } from 'react'
import { createCache } from './cache.ts'
import type { Directory } from './directory.ts'
import { isTwEtf, isUsCode } from './markets.ts'
import { loadQuotesFile } from './quotes.ts'
import type { QuotesFile } from './siteFiles.ts'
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
    const response = await fetch('/api/saved')
    const saved: Saved = response.ok ? await response.json() : { tw: [], us: [] }
    return [saved, await loadQuotesFile().catch(() => ({}))]
  })

export interface EtfListItem {
  code: string
  name: string
  market: 'tw' | 'us'
  /** 會列在表格裡。其他的只能勾選 */
  loaded: boolean
}

/** 可以比較的 ETF：已存檔的台股 ETF，依成交金額排序，後面接美股 */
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
    const tw = [...new Set([...saved.tw, ...chosen])]
      .filter((code) => !isUsCode(code) && isTwEtf(code))
      .sort((a, b) => amountOf(b) - amountOf(a))
      .map((code, order) => ({
        code,
        name: find(code)?.name ?? code,
        market: 'tw' as const,
        loaded: order < FIRST_TW || chosen.includes(code),
      }))
    const ready = new Set([...FIRST_US, ...saved.us, ...chosen])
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
