/** 左側功能選單的項目，也是網址 # 後面的第二段，例如 #2330/revenue */
export const VIEWS = [
  { id: 'overview', label: '走勢圖' },
  { id: 'valuation', label: '本益比' },
  { id: 'revenue', label: '月營收' },
  { id: 'eps', label: '每股盈餘' },
  { id: 'institutional', label: '三大法人' },
] as const

export type ViewId = (typeof VIEWS)[number]['id']

const DEFAULT_CODE = '2330'

/** 不認得的功能名稱會回到走勢圖 */
export function parseRoute(hash: string): { code: string; view: ViewId } {
  const [code = '', name] = hash.replace(/^#/, '').split('/')
  const view = VIEWS.find(({ id }) => id === name)?.id ?? 'overview'
  return { code: code.toUpperCase() || DEFAULT_CODE, view }
}

export const routeTo = (code: string, view: ViewId) =>
  view === 'overview' ? `#${code}` : `#${code}/${view}`
