// 證交所和櫃買中心公司基本資料的產業代碼，兩邊使用相同的編號
const NAMES: Record<string, string> = {
  '01': '水泥',
  '02': '食品',
  '03': '塑膠',
  '04': '紡織纖維',
  '05': '電機機械',
  '06': '電器電纜',
  '08': '玻璃陶瓷',
  '09': '造紙',
  '10': '鋼鐵',
  '11': '橡膠',
  '12': '汽車',
  '14': '建材營造',
  '15': '航運',
  '16': '觀光餐旅',
  '17': '金融保險',
  '18': '貿易百貨',
  '20': '其他',
  '21': '化學',
  '22': '生技醫療',
  '23': '油電燃氣',
  '24': '半導體',
  '25': '電腦及週邊設備',
  '26': '光電',
  '27': '通信網路',
  '28': '電子零組件',
  '29': '電子通路',
  '30': '資訊服務',
  '31': '其他電子',
  '32': '文化創意',
  '33': '農業科技',
  '35': '綠能環保',
  '36': '數位雲端',
  '37': '運動休閒',
  '38': '居家生活',
  '91': '存託憑證',
}

export const industryName = (code: string | undefined) =>
  code === undefined ? undefined : NAMES[code]

export const INDUSTRY_CODES = Object.keys(NAMES)

/**
 * 美股的產業分得很細（150 多種英文名稱），合併成大類，並盡量和台股使用相同的名稱。
 * 由上往下採用第一個符合的規則。
 */
const US_RULES: [pattern: RegExp, name: string][] = [
  [/semiconductor/i, '半導體'],
  [/software|edp services|programming|computer integrated/i, '軟體與網路服務'],
  [/computer|electronic comp|diversified electronic/i, '電腦及週邊設備'],
  [/telecommunications|communications equipment|radio and tele/i, '通信網路'],
  [/biotech|pharm|medic|hospital|health|dental|ophthalmic/i, '生技醫療'],
  [/real estate|building operators/i, '不動產'],
  [/bank|insur|finance|investment|savings|broker|blank check|trust/i, '金融保險'],
  [/auto|motor vehicle/i, '汽車'],
  [/oil|gas|coal|energy|petroleum/i, '能源'],
  [/electric utilit|power generation|water supply|environmental/i, '公用事業'],
  [/retail|store|catalog|distribution|wholesale|apparel|clothing|shoe/i, '零售與消費品'],
  [/beverage|food|farming|meat|dairy|tobacco|package goods|cosmetic|consumer/i, '零售與消費品'],
  [/restaurant|hotel|amusement|recreation|cruise|toy/i, '觀光餐旅'],
  [/broadcast|television|cable|movie|publishing|newspaper|advertising/i, '媒體娛樂'],
  [/railroad|marine|air freight|trucking|transport|airline|shipping/i, '航運'],
  [/aerospace|military|government|ordnance/i, '航太國防'],
  [/metal|steel|chemical|mining|paper|forest|plastic|container|textile/i, '原物料'],
  [/machinery|industrial|construction|electrical|engineering|building/i, '工業'],
]

export const usIndustryName = (subsector: string) =>
  US_RULES.find(([pattern]) => pattern.test(subsector))?.[1] ?? '其他'
