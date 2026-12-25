import type { ViewId } from './route.ts'
import { IS_LOCAL } from './source.ts'

export interface Suggestion {
  label: string
  /** 實際交給 AI 的問題，省略時和 label 相同 */
  question?: string
}

export const SUMMARY: Suggestion = {
  label: '整理近況重點',
  question: `請整理這檔股票的近況。依序說明股價與均線、本益比、營收、EPS${
    IS_LOCAL ? '、三大法人' : ''
  }，最後列出彼此矛盾或值得進一步查證的地方。`,
}

/** 依照中間視窗正在看的內容，提供相關的問題 */
export const SUGGESTIONS: Record<ViewId, Suggestion[]> = {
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
  compare: [{ label: '這幾檔的走勢差在哪裡？' }, SUMMARY],
}
