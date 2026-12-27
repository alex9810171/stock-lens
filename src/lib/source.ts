interface BuildEnv {
  DEV?: boolean
  VITE_PUBLIC_FINMIND?: string
}

/** npm run dev 是本機版，npm run build 是公開版。已存檔的歷史資料和三大法人不能公開，只有本機版使用。 */
export const isLocal = (env?: BuildEnv) => env?.DEV === true

/**
 * 是否由瀏覽器直接向 FinMind 查詢歷史資料。本機版一律使用。
 * 公開版預設不使用，要先得到 FinMind 同意，再把 VITE_PUBLIC_FINMIND 設成 true 重新建置。
 */
export const allowsFinmind = (env?: BuildEnv) => isLocal(env) || env?.VITE_PUBLIC_FINMIND === 'true'

// scripts 也會用到這個檔案，那裡沒有 import.meta.env
type Meta = ImportMeta & { env?: BuildEnv }

// 直接寫出 import.meta.env.DEV，建置公開版時才會換成 false，並移除只有本機版使用的程式
export const IS_LOCAL = (import.meta as Meta).env?.DEV === true
export const USES_FINMIND = allowsFinmind((import.meta as Meta).env)
/** 打開了 FinMind 開關的公開版。同樣直接寫出環境變數，沒有打開時才會移除分割紀錄的查詢 */
export const IS_OPEN_PUBLIC =
  !IS_LOCAL && (import.meta as Meta).env?.VITE_PUBLIC_FINMIND === 'true'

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
