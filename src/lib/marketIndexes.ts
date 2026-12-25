// 首頁的大盤指數、匯率和類股指數，以及它們在 FinMind 的代號
import type { Market } from './markets.ts'

export type IndexId = 'twse' | 'tpex' | 'sp500' | 'nasdaq' | 'usdtwd'

export interface MarketIndex {
  id: IndexId
  name: string
  /** FinMind 的代號 */
  code: string
  /** 台股大盤才有，用來列出這個市場的股票 */
  market?: Exclude<Market, 'us'>
  /** 匯率要看到小數第 3 位 */
  digits: 2 | 3
}

export const MARKET_INDEXES: MarketIndex[] = [
  { id: 'twse', name: '加權指數', code: 'TAIEX', market: 'twse', digits: 2 },
  { id: 'tpex', name: '櫃買指數', code: 'TPEx', market: 'tpex', digits: 2 },
  { id: 'sp500', name: 'S&P 500', code: '^GSPC', digits: 2 },
  { id: 'nasdaq', name: '那斯達克', code: '^IXIC', digits: 2 },
  { id: 'usdtwd', name: '美元／台幣', code: 'USD', digits: 3 },
]

/** 有歷史資料的上市類股指數。2023 年新增的綠能環保等四類，FinMind 沒有 */
export const SECTOR_CODES: Record<string, string> = {
  水泥: 'Cement',
  食品: 'Food',
  塑膠: 'Plastics',
  紡織纖維: 'Textiles',
  電機機械: 'ElectricMachinery',
  電器電纜: 'ElectricalCable',
  化學生技醫療: 'ChemicalBiotechnologyMedicalCare',
  化學: 'Chemical',
  生技醫療: 'BiotechnologyMedicalCare',
  玻璃陶瓷: 'GlassCeramic',
  造紙: 'PaperPulp',
  鋼鐵: 'IronSteel',
  橡膠: 'Rubber',
  汽車: 'Automobile',
  電子工業: 'Electronic',
  半導體: 'Semiconductor',
  電腦及週邊設備: 'ComputerPeripheralEquipment',
  光電: 'Optoelectronic',
  通信網路: 'CommunicationsInternet',
  電子零組件: 'ElectronicPartsComponents',
  電子通路: 'ElectronicProductsDistribution',
  資訊服務: 'InformationService',
  其他電子: 'OtherElectronic',
  建材營造: 'BuildingMaterialConstruction',
  航運: 'ShippingTransportation',
  觀光餐旅: 'Tourism',
  金融保險: 'FinancialInsurance',
  貿易百貨: 'TradingConsumersGoods',
  油電燃氣: 'OilGasElectricity',
  其他: 'Other',
}

/** 由幾個產業合起來的類股指數 */
const COMBINED: Record<string, string[]> = {
  化學生技醫療: ['化學', '生技醫療'],
  電子工業: [
    '半導體',
    '電腦及週邊設備',
    '光電',
    '通信網路',
    '電子零組件',
    '電子通路',
    '資訊服務',
    '其他電子',
  ],
}

/** 類股指數包含哪些產業 */
export const industriesOf = (sector: string): string[] => COMBINED[sector] ?? [sector]
