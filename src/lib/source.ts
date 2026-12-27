/**
 * 三種版本：
 * - local：npm run dev，全部功能都有
 * - open：公開版，而且打開了 FinMind 的開關，由訪客的瀏覽器查詢歷史資料和美股
 * - public：公開版，只使用累積的開放資料
 */
export type Edition = 'local' | 'open' | 'public'

// scripts 也會用到這個檔案，那裡沒有 import.meta.env
type Meta = ImportMeta & { env?: { DEV?: boolean; VITE_PUBLIC_FINMIND?: string } }

// 直接寫出 import.meta.env，建置時才會換成 true 或 false，並移除這個版本用不到的程式
export const IS_LOCAL = (import.meta as Meta).env?.DEV === true
/** 可以向 FinMind 查詢：本機版，或打開開關的公開版 */
export const USES_FINMIND =
  IS_LOCAL || (import.meta as Meta).env?.VITE_PUBLIC_FINMIND === 'true'
/** 打開開關的公開版 */
export const IS_OPEN_PUBLIC = USES_FINMIND && !IS_LOCAL
export const EDITION: Edition = IS_LOCAL ? 'local' : USES_FINMIND ? 'open' : 'public'

/** 寫在給 AI 的文字裡 */
export const SOURCE_NAME = USES_FINMIND ? 'FinMind，以及臺灣證券交易所和證券櫃檯買賣中心開放資料'
  : '臺灣證券交易所和證券櫃檯買賣中心開放資料'

/** 美股 EPS 的說明 */
export const US_EPS_METHOD =
  '公司公布的調整後 EPS，通常不含一次性項目，和財報的 EPS 可能不同。季度以結束的月份標示，和公司的會計年度不一定相同'

/** 單季 EPS 的計算方式 */
export const EPS_METHOD = USES_FINMIND
  ? '第四季沒有單季財報，數值由全年推算'
  : '單季數值由各季的累計 EPS 相減算出'
