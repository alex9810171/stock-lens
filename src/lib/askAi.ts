// 把問題和數據交給本機資料服務，由它向 Gemini 提問。只在本機版使用。
import { requestLocalApi } from './localApi.ts'

export interface Exchange {
  question: string
  answer: string
}

/** 每次提問都是獨立的，所以附上最近幾次問答，才能接著追問 */
export function withHistory(prompt: string, earlier: Exchange[]): string {
  if (earlier.length === 0) return prompt
  const history = earlier.map(({ question, answer }) => `問：${question}\n答：${answer}`).join('\n\n')
  return `${prompt}
## 先前的問答

${history}

請回答最上面的新問題，不要重複先前已經說過的內容。
`
}

const HISTORY = 3

export const askAi = (prompt: string, earlier: Exchange[], signal: AbortSignal) =>
  requestLocalApi<{ text: string; model: string }>('ask', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: withHistory(prompt, earlier.slice(-HISTORY)) }),
    signal,
  })
