// 「問 AI」向 Gemini 提問。只在本機版使用，key 由 env.ts 提供。
// 用 Interactions API，格式見 https://ai.google.dev/api/interactions-api
import { ServiceError } from './finmind-cache.ts'

const API = 'https://generativelanguage.googleapis.com/v1beta/interactions'

/** 依序嘗試。前面的免費次數用完或暫時沒有回應時，改用次數較多的小模型 */
export const MODELS = ['gemini-helium', 'gemini-3.5-flash-lite']

const TIMEOUT = 90_000

/** 問題加數據的字數上限，正常的提問大約幾千字 */
const INPUT_LIMIT = 100_000

const STYLE =
  '用繁體中文和台灣用語回答，先講結論，再說明依據。用簡短的段落和「- 」條列，不要用表格、標題或程式碼格式。'

export interface Answer {
  text: string
  model: string
}

interface Options {
  key: string | undefined
  model?: string
  fetch?: typeof globalThis.fetch
}

interface Interaction {
  steps?: { type?: string; content?: { type?: string; text?: string }[] }[]
}

/** 思考過程等其他步驟略過，只取回答的文字 */
export const readAnswer = ({ steps = [] }: Interaction): string =>
  steps
    .filter(({ type }) => type === 'model_output')
    .flatMap(({ content = [] }) => content)
    .filter(({ type }) => type === 'text')
    .map(({ text = '' }) => text)
    .join('')
    .trim()

/** 訊息會直接給使用者看，所以寫出原因和下一步，不包含 key */
function explain(status: number, detail: string): ServiceError {
  if (/API_KEY_INVALID|API key not valid|expired/i.test(detail) || status === 401) {
    return new ServiceError(401, 'Gemini 的 key 不正確或已經失效，請檢查 .env 的 GEMINI_API_KEY。')
  }
  if (status === 429) {
    return new ServiceError(429, 'Gemini 目前的使用次數用完了，請稍後或明天再試。')
  }
  if (status === 403) {
    return new ServiceError(403, 'Google 不允許這個 key 使用 Gemini，請到 Google AI Studio 查看專案狀態。')
  }
  if (status >= 500) return new ServiceError(502, 'Gemini 暫時沒有回應，請稍後再試。')
  return new ServiceError(502, `Gemini 無法回答這個問題（HTTP ${status}）。`)
}

export async function askGemini(
  input: unknown,
  { key, model, fetch = globalThis.fetch }: Options,
): Promise<Answer> {
  if (!key) throw new ServiceError(404, '還沒有設定 Gemini 的 key。')
  if (typeof input !== 'string' || !input.trim()) throw new ServiceError(400, '沒有問題內容。')
  if (input.length > INPUT_LIMIT) throw new ServiceError(413, '問題和數據太長。')

  let problem = new ServiceError(502, 'Gemini 暫時沒有回應，請稍後再試。')
  for (const name of model ? [model] : MODELS) {
    const response = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        model: name,
        input,
        system_instruction: STYLE,
        // 不把對話存在 Google 的伺服器，追問時由網站附上先前的問答
        store: false,
        // 數字都已經算好，不需要長時間思考
        generation_config: { thinking_level: 'low' },
      }),
      signal: AbortSignal.timeout(TIMEOUT),
    }).catch(() => null)
    if (!response) {
      problem = new ServiceError(502, '連不到 Gemini，請檢查網路後再試。')
      continue
    }
    if (response.ok) {
      const text = readAnswer((await response.json()) as Interaction)
      if (text) return { text, model: name }
      problem = new ServiceError(502, 'Gemini 沒有給出回答，請換個方式問。')
      continue
    }
    problem = explain(response.status, await response.text())
    // key 或內容有問題時，換模型也沒有用
    if (![404, 429].includes(response.status) && response.status < 500) throw problem
  }
  throw problem
}
