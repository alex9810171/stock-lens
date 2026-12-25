// 讀取 .env 裡的 API key。每次使用時才讀，貼上 key 後不必重新啟動。
// key 只留在這台電腦的服務裡，不會傳給網頁，也不會提交到 git。
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

export interface Keys {
  gemini?: string
  /** 指定 Gemini 的模型，省略時用預設 */
  geminiModel?: string
  alphaVantage?: string
}

const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url))

export async function readKeys(file = ENV_FILE): Promise<Keys> {
  const values = parseEnv(await readFile(file, 'utf8').catch(() => ''))
  const get = (name: string) => values[name]?.trim() || undefined
  return {
    gemini: get('GEMINI_API_KEY'),
    geminiModel: get('GEMINI_MODEL'),
    alphaVantage: get('ALPHA_VANTAGE_KEY'),
  }
}
