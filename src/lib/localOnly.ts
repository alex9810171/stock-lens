// 只有本機版才能使用的程式，集中在這裡載入。
// 條件要直接寫在 import 前面，建置公開版時才會整個移除，不會產生可以下載的檔案。

const unavailable = () => Promise.reject(new Error('公開版不提供這項資料。'))

/** 美股資料 */
export const loadUsModule: () => Promise<typeof import('./finmindUs.ts')> = import.meta.env?.DEV
  ? () => import('./finmindUs.ts')
  : unavailable
