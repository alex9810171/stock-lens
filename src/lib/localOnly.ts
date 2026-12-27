// 不是每個版本都能使用的程式，集中在這裡載入。沒有特別說明的只有本機版才有。
// 條件要直接寫在 import 前面，建置公開版時才會整個移除，不會產生可以下載的檔案。

const unavailable = () => Promise.reject(new Error('公開版不提供這項資料。'))

/** 美股資料。公開版打開 FinMind 的開關時也有 */
export const loadUsModule: () => Promise<typeof import('./finmindUs.ts')> =
  import.meta.env?.DEV || import.meta.env?.VITE_PUBLIC_FINMIND === 'true'
    ? () => import('./finmindUs.ts')
    : unavailable

/** 向 Gemini 提問 */
export const loadAskModule: () => Promise<typeof import('./askAi.ts')> = import.meta.env?.DEV
  ? () => import('./askAi.ts')
  : unavailable

/** 「ETF 資料」分頁給 AI 的文字 */
export const loadEtfTextModule: () => Promise<typeof import('./etfText.ts')> = import.meta.env?.DEV
  ? () => import('./etfText.ts')
  : unavailable

/** 美股的財報、EPS、除息日和 ETF 資料 */
export const loadUsFundamentals: () => Promise<typeof import('./usFundamentals.ts')> = import.meta.env
  ?.DEV
  ? () => import('./usFundamentals.ts')
  : unavailable
