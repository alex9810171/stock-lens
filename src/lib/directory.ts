// 所有股票的名稱和市場，搜尋、側欄和標題共用。
// 台股清單是專案裡的檔案；美股清單向 FinMind 查詢，等用到時才載入。
import { useEffect, useSyncExternalStore } from 'react'
import { loadUsModule } from './localOnly.ts'
import { isUsCode } from './markets.ts'
import { IS_LOCAL, USES_FINMIND } from './source.ts'
import type { StockListFile } from './siteFiles.ts'
import { toStocks, unknownStock, type Stock } from './stocks.ts'
import { US_ETFS } from './usEtfs.ts'

export interface Directory {
  status: 'loading' | 'ready' | 'error'
  /** 台股清單的日期 */
  date?: string
  tw: Stock[]
  us: Stock[]
  usStatus: 'idle' | 'loading' | 'ready' | 'error'
  find: (code: string) => Stock | undefined
}

/** 美股清單載入前，先用內建的名稱 */
const US_NAMES: [string, string][] = [
  ['AAPL', 'Apple'],
  ['NVDA', 'NVIDIA'],
  ['MSFT', 'Microsoft'],
  ['GOOGL', 'Alphabet'],
  ['TSM', '台積電 ADR'],
]
const BUILT_IN_US: Stock[] = USES_FINMIND
  ? [
      ...US_NAMES.map(([code, name]): Stock => ({ code, name, market: 'us', kind: 'stock' })),
      ...US_ETFS.map(([code, name]): Stock => ({ code, name, market: 'us', kind: 'etf' })),
    ]
  : []

function build(parts: Omit<Directory, 'find'>): Directory {
  const byCode = new Map([...parts.us, ...parts.tw].map((stock) => [stock.code, stock]))
  return { ...parts, find: (code) => byCode.get(code) }
}

let directory = build({ status: 'loading', tw: [], us: BUILT_IN_US, usStatus: 'idle' })
const listeners = new Set<() => void>()

function update(changes: Partial<Directory>) {
  directory = build({ ...directory, ...changes })
  listeners.forEach((listener) => listener())
}

async function fetchTw() {
  const response = await fetch(`${import.meta.env.BASE_URL}data/stocks.json`)
  if (!response.ok) throw new Error(`股票清單載入失敗（HTTP ${response.status}）`)
  const file: StockListFile = await response.json()
  update({ status: 'ready', date: file.date, tw: toStocks(file) })
}

let started = false
function loadTw() {
  if (started) return
  started = true
  fetchTw().catch(() => {
    // 下次換頁時再試一次。這段期間仍然可以用代號查詢
    started = false
    update({ status: 'error' })
  })
}

/** 載入全部美股的名稱。同一次瀏覽只查詢一次，失敗時下次用到再試 */
export function loadUs() {
  if (!USES_FINMIND || directory.usStatus === 'loading' || directory.usStatus === 'ready') return
  update({ usStatus: 'loading' })
  loadUsModule()
    .then(({ fetchUsStocks }) => fetchUsStocks())
    .then((stocks) => {
      // 內建的簡短名稱比較好讀，優先使用
      const known = new Map(BUILT_IN_US.map((stock) => [stock.code, stock]))
      const us = stocks
        // 公開版不提供指數，見 route.ts
        .filter(({ code }) => IS_LOCAL || !code.startsWith('^'))
        .map((stock) => ({ ...stock, ...known.get(stock.code) }))
      update({ us, usStatus: 'ready' })
    })
    .catch(() => update({ usStatus: 'error' }))
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** withUs 為 true 時，載入完整的美股清單 */
export function useDirectory(withUs = false): Directory {
  useEffect(loadTw, [])
  useEffect(() => {
    if (withUs) loadUs()
  }, [withUs])
  return useSyncExternalStore(subscribe, () => directory)
}

/** 找不到時用代號當名稱，頁面仍然可以查詢股價 */
export const stockOf = ({ find }: Directory, code: string): Stock => find(code) ?? unknownStock(code)

/** 有不認得的美股代號時，載入完整清單，才能顯示名稱 */
export function useUsNames(codes: string[], { find }: Directory) {
  const isMissing = codes.some((code) => isUsCode(code) && !find(code))
  useEffect(() => {
    if (isMissing) loadUs()
  }, [isMissing])
}
