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

export const IS_LOCAL = isLocal(import.meta.env)
export const USES_FINMIND = allowsFinmind(import.meta.env)

/** 寫在給 AI 的文字裡 */
export const SOURCE_NAME = USES_FINMIND ? 'FinMind 與臺灣證券交易所開放資料' : '臺灣證券交易所開放資料'

/** 單季 EPS 的計算方式 */
export const EPS_METHOD = USES_FINMIND
  ? '第四季沒有單季財報，數值由全年推算'
  : '單季數值由各季的累計 EPS 相減算出'
