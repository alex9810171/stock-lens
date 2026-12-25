import {
  buildEtfFollowUp,
  buildEtfPrompt,
  buildFollowUp,
  buildPortfolioFollowUp,
  buildPortfolioPrompt,
  buildPrompt,
  DATA_NAMES,
  type EtfPromptData,
  type PortfolioPromptData,
  type PromptData,
} from './aiPrompt.ts'
import { todayInTaipei } from './dates.ts'
import { loadPromptData } from './promptData.ts'
import { ETF_SUGGESTIONS, PORTFOLIO_SUGGESTIONS, suggestionsFor, type Suggestion } from './questions.ts'
import type { ViewId } from './route.ts'
import type { Stock } from './stocks.ts'

/** 「問 AI」正在談的內容：一檔股票、ETF 比較或投資組合 */
export interface Topic {
  /** 接在「想了解」後面 */
  name: string
  suggestions: Suggestion[]
  /** 附上數據的完整文字。資料全部載入失敗時 text 是空的，missing 是缺少的項目 */
  build: (question: string) => Promise<{ text: string; missing: string[] }>
  /** 只有問題，用在同一個 AI 對話裡追問 */
  followUp: (question: string) => string
  /** 內容包含個人資料，複製前要先讓使用者看過 */
  isPrivate?: boolean
}

export const stockTopic = (stock: Stock, view: ViewId): Topic => ({
  name: stock.name,
  suggestions: suggestionsFor(stock, view),
  followUp: (question) => buildFollowUp(stock, question),
  async build(question) {
    const today = todayInTaipei()
    const data = await loadPromptData(stock, view, today)
    const names = (Object.keys(DATA_NAMES) as (keyof PromptData)[]).filter(
      (name) => data[name] !== undefined,
    )
    const failed = names.filter((name) => data[name] === null)
    return {
      text: failed.length === names.length ? '' : buildPrompt(stock, data, today, question),
      missing: failed.map((name) => DATA_NAMES[name]),
    }
  },
})

export const etfTopic = (data: EtfPromptData): Topic => ({
  name: '這些 ETF ',
  suggestions: ETF_SUGGESTIONS,
  followUp: buildEtfFollowUp,
  build: async (question) => ({
    text: data.rows.length > 0 ? buildEtfPrompt(data, todayInTaipei(), question) : '',
    missing: [],
  }),
})

export const portfolioTopic = (data: PortfolioPromptData): Topic => ({
  name: `「${data.name}」`,
  suggestions: PORTFOLIO_SUGGESTIONS,
  followUp: buildPortfolioFollowUp,
  isPrivate: true,
  build: async (question) => ({
    text: data.holdings.length > 0 ? buildPortfolioPrompt(data, todayInTaipei(), question) : '',
    missing: [],
  }),
})
