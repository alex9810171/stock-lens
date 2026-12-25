import { asRecord } from './json.ts'
import { createStore } from './storage.ts'

export type WatchMarket = 'tw' | 'us'

export interface Watchlist {
  id: string
  name: string
  codes: string[]
}

export interface Watchlists {
  tw: Watchlist[]
  us: Watchlist[]
  /** 目前顯示的清單 */
  active: Record<WatchMarket, string>
}

const DEFAULTS: Watchlists = {
  tw: [{ id: 'tw', name: '我的自選股', codes: ['2330', '2317', '2454', '2308', '2881', '0050'] }],
  us: [{ id: 'us', name: '我的自選股', codes: ['AAPL', 'NVDA', 'MSFT', 'GOOGL', 'TSM'] }],
  active: { tw: 'tw', us: 'us' },
}

/** 內容不完整的清單略過，每個市場至少保留一個清單 */
export function parseWatchlists(saved: unknown): Watchlists {
  const record = asRecord(saved)
  const active = asRecord(record.active)
  const listsOf = (market: WatchMarket): Watchlist[] => {
    const lists = (Array.isArray(record[market]) ? record[market] : []).flatMap((item) => {
      const { id, name, codes } = asRecord(item)
      if (typeof id !== 'string' || typeof name !== 'string' || !Array.isArray(codes)) return []
      return [{ id, name, codes: codes.filter((code) => typeof code === 'string') }]
    })
    return lists.length > 0 ? lists : DEFAULTS[market]
  }
  const lists = { tw: listsOf('tw'), us: listsOf('us') }
  const activeOf = (market: WatchMarket) =>
    lists[market].find(({ id }) => id === active[market])?.id ?? lists[market][0]!.id
  return { ...lists, active: { tw: activeOf('tw'), us: activeOf('us') } }
}

export const watchlists = createStore('stock-lens:watchlists', parseWatchlists)

export const activeList = (all: Watchlists, market: WatchMarket): Watchlist =>
  all[market].find(({ id }) => id === all.active[market])!

export type WatchSort = 'custom' | 'change' | 'code'

const updateList = (market: WatchMarket, id: string, change: (list: Watchlist) => Watchlist) =>
  watchlists.set((all) => ({
    ...all,
    [market]: all[market].map((list) => (list.id === id ? change(list) : list)),
  }))

/** 加入目前的清單，已經有的不重複加入 */
export const addToList = (market: WatchMarket, id: string, code: string) =>
  updateList(market, id, (list) =>
    list.codes.includes(code) ? list : { ...list, codes: [...list.codes, code] },
  )

export const removeFromList = (market: WatchMarket, id: string, code: string) =>
  updateList(market, id, (list) => ({ ...list, codes: list.codes.filter((item) => item !== code) }))

/** 往前或往後移動一格 */
export const moveInList = (market: WatchMarket, id: string, code: string, step: 1 | -1) =>
  updateList(market, id, (list) => ({ ...list, codes: moved(list.codes, code, step) }))

export function moved(codes: string[], code: string, step: 1 | -1): string[] {
  const from = codes.indexOf(code)
  const to = from + step
  if (from < 0 || to < 0 || to >= codes.length) return codes
  const next = [...codes]
  next.splice(from, 1)
  next.splice(to, 0, code)
  return next
}

export const renameList = (market: WatchMarket, id: string, name: string) =>
  updateList(market, id, (list) => ({ ...list, name }))

export function addList(market: WatchMarket, name: string) {
  const list: Watchlist = { id: crypto.randomUUID(), name, codes: [] }
  watchlists.set((all) => ({
    ...all,
    [market]: [...all[market], list],
    active: { ...all.active, [market]: list.id },
  }))
}

/** 每個市場至少保留一個清單 */
export function removeList(market: WatchMarket, id: string) {
  watchlists.set((all) => {
    const rest = all[market].filter((list) => list.id !== id)
    if (rest.length === 0) return all
    const active = all.active[market] === id ? rest[0]!.id : all.active[market]
    return { ...all, [market]: rest, active: { ...all.active, [market]: active } }
  })
}

export const showList = (market: WatchMarket, id: string) =>
  watchlists.set((all) => ({ ...all, active: { ...all.active, [market]: id } }))
