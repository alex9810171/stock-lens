/**
 * 每種資料要載入最近幾個月。
 * 畫面和「問 AI」要用相同的範圍，才能共用查詢結果，不多花查詢次數。
 */
export const HISTORY_MONTHS = {
  // 走勢圖可以顯示全部。FinMind 最早到 1992 年，不論範圍多長都只算 1 次查詢
  prices: 12 * 40,
  valuations: 36,
  // 圖表 36 個月，多抓一年才能計算年增率，再加 2 個月是因為營收隔月才公布
  revenue: 36 + 12 + 2,
  // 圖表 12 季，多抓一年才能計算年增率，再加 8 個月是因為財報晚公布，而且最早一季可能不採用
  eps: 12 * 3 + 12 + 8,
  institutional: 3,
  margin: 6,
  // 表格 8 季，至少要多抓一年半才能計算近四季和平均權益。和 EPS 相同，損益表才能共用查詢結果
  statements: 12 * 3 + 12 + 8,
}

/** 走勢圖可以選的範圍，單位是月 */
export const PRICE_RANGES = [
  { label: '1月', value: 1 },
  { label: '3月', value: 3 },
  { label: '6月', value: 6 },
  { label: '1年', value: 12 },
  { label: '3年', value: 36 },
  { label: '10年', value: 120 },
  { label: '全部', value: HISTORY_MONTHS.prices },
]
