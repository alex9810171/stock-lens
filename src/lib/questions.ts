import { viewsFor, type ViewId } from './route.ts'
import type { Stock } from './stocks.ts'

export interface Suggestion {
  label: string
  /** 實際交給 AI 的問題，省略時和 label 相同 */
  question?: string
}

const SUMMARY: Suggestion = { label: '整理近況重點' }

/** 依照中間視窗正在看的內容，提供相關的問題 */
const SUGGESTIONS: Record<ViewId, Suggestion[]> = {
  overview: [
    SUMMARY,
    { label: '股價和三條均線的關係說明了什麼？' },
    { label: '最近的成交量有沒有異常？' },
  ],
  valuation: [
    { label: '目前的本益比在近 3 年算高還是低？' },
    { label: '本益比的變化主要來自股價還是 EPS？' },
    SUMMARY,
  ],
  revenue: [
    { label: '營收成長是在加速還是放緩？' },
    { label: '哪幾個月的年增率特別突出？' },
    SUMMARY,
  ],
  eps: [{ label: '獲利成長是否穩定？' }, { label: '營收和 EPS 的走勢一致嗎？' }, SUMMARY],
  institutional: [
    { label: '三大法人最近的動向如何？' },
    { label: '法人買賣和股價走勢一致嗎？' },
    SUMMARY,
  ],
  margin: [
    { label: '融資餘額和股價的走勢一致嗎？' },
    { label: '券資比代表什麼？目前算高嗎？' },
    SUMMARY,
  ],
  dividends: [{ label: '配息穩定嗎？' }, { label: '殖利率的變化來自股價還是配息？' }, SUMMARY],
  financials: [
    { label: '毛利率和營益率的趨勢如何？' },
    { label: 'ROE 的變化主要來自哪裡？' },
    SUMMARY,
  ],
  profile: [{ label: '費用和持股有什麼特點？' }, { label: '持股集中在哪些公司？' }, SUMMARY],
  compare: [{ label: '這幾檔的走勢差在哪裡？' }, SUMMARY],
}

/** 「整理近況重點」要依序說明的項目，只列這檔股票有的資料 */
const TOPICS: [ViewId, string][] = [
  ['valuation', '本益比'],
  ['revenue', '營收'],
  ['eps', 'EPS'],
  ['institutional', '三大法人'],
  ['dividends', '配息'],
]

export function suggestionsFor(
  stock: Pick<Stock, 'market' | 'kind'> & { code?: string },
  view: ViewId,
  views: ViewId[] = viewsFor(stock).map(({ id }) => id),
): Suggestion[] {
  const topics = ['股價與均線', ...TOPICS.filter(([id]) => views.includes(id)).map(([, name]) => name)]
  const question = `請整理這檔${stock.kind === 'etf' ? ' ETF ' : '股票'}的近況。依序說明${topics.join('、')}，最後列出彼此矛盾或值得進一步查證的地方。`
  return SUGGESTIONS[view].map((item) => (item === SUMMARY ? { ...item, question } : item))
}

export const ETF_SUGGESTIONS: Suggestion[] = [
  { label: '這幾檔的漲跌差在哪裡？' },
  { label: '配息和股價漲跌各貢獻多少？' },
  { label: '哪幾檔的回落比較大？' },
]

export const PORTFOLIO_SUGGESTIONS: Suggestion[] = [
  { label: '哪幾檔對損益影響最大？' },
  { label: '持股是不是集中在少數幾檔？' },
  { label: '匯率影響了多少？' },
]
