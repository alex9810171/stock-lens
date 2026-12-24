/**
 * 本機開發時才使用 FinMind。它的條款不允許公開展示，
 * 所以 npm run build 建置出來的網站只使用累積的證交所開放資料。
 */
export const USES_FINMIND: boolean = import.meta.env?.DEV === true

/** 寫在給 AI 的文字裡 */
export const SOURCE_NAME = USES_FINMIND ? 'FinMind 與臺灣證券交易所開放資料' : '臺灣證券交易所開放資料'

/** 單季 EPS 的計算方式 */
export const EPS_METHOD = USES_FINMIND
  ? '第四季沒有單季財報，數值由全年推算'
  : '單季數值由各季的累計 EPS 相減算出'
