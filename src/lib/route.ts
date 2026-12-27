import { RANKINGS, type RankingId } from './marketFile.ts'
import { MARKET_INDEXES, type IndexId } from './marketIndexes.ts'
import { isUsCode } from './markets.ts'
import { services } from './services.ts'
import { EDITION, type Edition } from './source.ts'
import type { Stock } from './stocks.ts'

/** 個股頁上方的分頁，也是網址 # 後面的第二段，例如 #2330/revenue */
const ALL_VIEWS = [
  { id: 'overview', label: '走勢圖' },
  { id: 'valuation', label: '本益比' },
  { id: 'revenue', label: '月營收' },
  { id: 'eps', label: '每股盈餘' },
  { id: 'institutional', label: '三大法人' },
  { id: 'margin', label: '融資融券' },
  { id: 'dividends', label: '股利' },
  { id: 'financials', label: '財報' },
  { id: 'profile', label: 'ETF 資料' },
  { id: 'compare', label: '比較' },
] as const

export type ViewId = (typeof ALL_VIEWS)[number]['id']

/** 只有一般公司才有的項目，ETF 沒有 */
const COMPANY_VIEWS: ViewId[] = ['valuation', 'revenue', 'eps', 'financials']
/** 需要向 FinMind 查詢，公開版要打開開關才有 */
const FINMIND_VIEWS: ViewId[] = ['margin', 'dividends', 'financials']
/** 只有本機版才有 */
const LOCAL_VIEWS: ViewId[] = ['profile', 'compare']
/** 美股一定有資料的項目 */
const US_VIEWS: ViewId[] = ['overview', 'dividends', 'compare']
/** 設定 Alpha Vantage 的 key 後才有的項目 */
const US_COMPANY_VIEWS: ViewId[] = ['valuation', 'eps', 'financials']

/**
 * 這檔股票有哪些分頁。
 * 上市股票的三大法人沒有開放資料，公開的網站不提供，上櫃股票則有。公開版的美股只有股價。
 */
export const viewsFor = (
  stock: Pick<Stock, 'market' | 'kind'> & { code?: string },
  edition: Edition = EDITION,
  hasUsData = services.get().usData,
) =>
  ALL_VIEWS.filter(({ id }) => {
    if (LOCAL_VIEWS.includes(id) && edition !== 'local') return false
    if (FINMIND_VIEWS.includes(id) && edition === 'public') return false
    if (stock.market === 'us') {
      if (edition !== 'local') return id === 'overview'
      // ^GSPC 這類指數沒有公司資料
      if (US_VIEWS.includes(id)) return true
      if (!hasUsData || stock.code?.startsWith('^')) return false
      return stock.kind === 'etf' ? id === 'profile' : US_COMPANY_VIEWS.includes(id)
    }
    if (id === 'profile') return stock.kind === 'etf'
    if (COMPANY_VIEWS.includes(id)) return stock.kind === 'stock'
    return id !== 'institutional' || edition === 'local' || stock.market === 'tpex'
  })

export type Route =
  | {
      page: 'stock'
      code: string
      view: ViewId
      /** 從哪個畫面點進來，用來顯示返回按鈕，左側也維持原本的清單 */
      from?: 'etf' | 'portfolio'
    }
  | { page: 'home' }
  | { page: 'screener' }
  | { page: 'etf' }
  | { page: 'portfolio' }
  | { page: 'recurring' }
  | { page: 'dividends' }
  // 首頁各區塊的詳細內容
  | { page: 'index'; id: IndexId }
  | { page: 'ranking'; id: RankingId; market: RankingMarket }
  /** 沒有選類股時列出全部 */
  | { page: 'sectors'; name: string | null }
  | { page: 'upcoming' }
  | { page: 'watchlist'; market: 'tw' | 'us' }

/** 從首頁各區塊點進來的畫面 */
export type DetailRoute = Extract<
  Route,
  { page: 'index' | 'ranking' | 'sectors' | 'upcoming' | 'watchlist' }
>

const DETAIL_PAGES = ['index', 'ranking', 'sectors', 'upcoming', 'watchlist']

export const isDetail = (route: Route): route is DetailRoute => DETAIL_PAGES.includes(route.page)

export type RankingMarket = 'all' | 'twse' | 'tpex'

export type Mode = 'home' | 'tw' | 'us' | 'etf' | 'portfolio'

/** 網址可能被改壞（例如多了單獨的 %），解不開時當成沒有內容 */
function decode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return ''
  }
}

/** 首頁各區塊的詳細內容。不認得的網址回到首頁或預設的選項 */
function parseDetail(path: string, params: URLSearchParams, edition: Edition): Route | null {
  const [, page, second = ''] = path.split('/')
  if (page === 'index') {
    const index = MARKET_INDEXES.find(({ id }) => id === second)
    return index && (edition === 'local' || index.market) ? { page, id: index.id } : null
  }
  if (page === 'ranking') {
    const market = params.get('market')
    return {
      page,
      id: RANKINGS.find(({ id }) => id === second)?.id ?? 'up',
      market: market === 'twse' || market === 'tpex' ? market : 'all',
    }
  }
  if (page === 'sectors') return { page, name: decode(second) || null }
  if (page === 'upcoming') return { page }
  if (page === 'watchlist') return { page, market: edition !== 'public' && second === 'us' ? 'us' : 'tw' }
  return null
}

export const routeToRanking = (id: RankingId, market: RankingMarket = 'all') =>
  `#/ranking/${id}${market === 'all' ? '' : `?market=${market}`}`

export const routeToSector = (name: string) => `#/sectors/${encodeURIComponent(name)}`

/** 公開版要打開開關才有美股，而且只有股票和 ETF。指數只在本機版提供 */
const canShowUs = (code: string, edition: Edition) =>
  edition === 'local' || (edition === 'open' && !code.startsWith('^'))

/** 沒有代號時是首頁，不認得的分頁會回到走勢圖。這個版本沒有的畫面也回到首頁 */
export function parseRoute(hash: string, edition: Edition = EDITION): Route {
  const isLocal = edition === 'local'
  const [path = '', query = ''] = hash.replace(/^#/, '').split('?')
  if (path === '/screener') return { page: 'screener' }
  if (edition !== 'public' && path === '/etf') return { page: 'etf' }
  if (isLocal && path === '/portfolio') return { page: 'portfolio' }
  if (isLocal && path === '/recurring') return { page: 'recurring' }
  if (isLocal && path === '/dividends') return { page: 'dividends' }

  const params = new URLSearchParams(query)
  const detail = path.startsWith('/') ? parseDetail(path, params, edition) : null
  if (detail) return detail

  const [first = '', name] = path.split('/')
  const code = decode(first).toUpperCase()
  if (!code || path.startsWith('/') || (isUsCode(code) && !canShowUs(code, edition))) return { page: 'home' }
  const view = ALL_VIEWS.find(({ id }) => id === name)?.id ?? 'overview'
  const from = params.get('from')
  const hasOrigin = (from === 'etf' && edition !== 'public') || (from === 'portfolio' && isLocal)
  return {
    page: 'stock',
    code,
    view,
    ...(hasOrigin && { from }),
  }
}

export const routeTo = (
  code: string,
  view: ViewId = 'overview',
  from?: 'etf' | 'portfolio',
) =>
  `#${encodeURIComponent(code)}${view === 'overview' ? '' : `/${view}`}${from ? `?from=${from}` : ''}`

/** 左側四個按鈕中，目前是哪一個 */
export function modeOf(route: Route): Mode {
  if (route.page === 'stock') return route.from ?? (isUsCode(route.code) ? 'us' : 'tw')
  if (route.page === 'etf' || route.page === 'portfolio') return route.page
  // 看美股自選股的詳情時，左側也列出美股
  return route.page === 'watchlist' && route.market === 'us' ? 'us' : 'home'
}
