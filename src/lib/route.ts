import { isUsCode } from './markets.ts'
import { IS_LOCAL } from './source.ts'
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
  { id: 'compare', label: '比較' },
] as const

export type ViewId = (typeof ALL_VIEWS)[number]['id']

/** 只有一般公司才有的項目，ETF 沒有 */
const COMPANY_VIEWS: ViewId[] = ['valuation', 'revenue', 'eps', 'financials']
/** 需要 FinMind 的歷史資料，公開版不提供 */
const LOCAL_VIEWS: ViewId[] = ['margin', 'dividends', 'financials', 'compare']
/** 美股目前有資料的項目 */
const US_VIEWS: ViewId[] = ['overview', 'dividends', 'compare']

/**
 * 這檔股票有哪些分頁。
 * 上市股票的三大法人沒有開放資料，公開的網站不提供，上櫃股票則有。
 */
export const viewsFor = (stock: Pick<Stock, 'market' | 'kind'>, isLocal = IS_LOCAL) =>
  ALL_VIEWS.filter(({ id }) => {
    if (LOCAL_VIEWS.includes(id) && !isLocal) return false
    if (stock.market === 'us') return US_VIEWS.includes(id)
    if (COMPANY_VIEWS.includes(id)) return stock.kind === 'stock'
    return id !== 'institutional' || isLocal || stock.market === 'tpex'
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

export type Mode = 'home' | 'tw' | 'us' | 'etf' | 'portfolio'

/** 網址可能被改壞（例如多了單獨的 %），解不開時當成沒有代號 */
function decodeCode(text: string): string {
  try {
    return decodeURIComponent(text).toUpperCase()
  } catch {
    return ''
  }
}

/** 沒有代號時是首頁，不認得的分頁會回到走勢圖。美股、ETF 表現和投資組合只在本機版提供 */
export function parseRoute(hash: string, isLocal = IS_LOCAL): Route {
  const [path = '', query = ''] = hash.replace(/^#/, '').split('?')
  if (path === '/screener') return { page: 'screener' }
  if (isLocal && path === '/etf') return { page: 'etf' }
  if (isLocal && path === '/portfolio') return { page: 'portfolio' }
  if (isLocal && path === '/recurring') return { page: 'recurring' }
  if (isLocal && path === '/dividends') return { page: 'dividends' }

  const [first = '', name] = path.split('/')
  const code = decodeCode(first)
  if (!code || path.startsWith('/') || (!isLocal && isUsCode(code))) return { page: 'home' }
  const view = ALL_VIEWS.find(({ id }) => id === name)?.id ?? 'overview'
  const from = new URLSearchParams(query).get('from')
  return {
    page: 'stock',
    code,
    view,
    ...(isLocal && (from === 'etf' || from === 'portfolio') && { from }),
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
  if (['screener', 'recurring', 'dividends'].includes(route.page)) return 'home'
  if (route.page !== 'stock') return route.page as Mode
  return route.from ?? (isUsCode(route.code) ? 'us' : 'tw')
}
