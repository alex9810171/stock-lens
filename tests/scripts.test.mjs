import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import {
  buildQuotes,
  buildStockFiles,
  collectStocks,
  findFirstDayFlat,
} from '../scripts/build-stock-files.ts'
import { parseCsv } from '../scripts/csv.ts'
import { parseIndex, parseSectors, parseUpcoming } from '../scripts/parse-market.ts'
import { isListed } from '../scripts/parse-tpex.ts'
import { parseEps, parsePrices, parseRevenue, parseValuations } from '../scripts/parse-twse.ts'
import { listPeriods, mergePeriod, readTable, saveDaily } from '../scripts/store.ts'

let root
before(async () => {
  root = await mkdtemp(join(tmpdir(), 'stock-lens-'))
})
after(() => rm(root, { recursive: true }))

test('CSV 處理 BOM、引號、逗號和換行', () => {
  const text = '\uFEFF代號,備註\r\n"1101","一,二"\r\n"2330","說""明""\n第二行"\r\n9999,\r\n'
  assert.deepEqual(parseCsv(text), [
    { 代號: '1101', 備註: '一,二' },
    { 代號: '2330', 備註: '說"明"\n第二行' },
    { 代號: '9999', 備註: '' },
  ])
  assert.deepEqual(parseCsv('a,b\n1,'), [{ a: '1', b: '' }])
  assert.throws(() => parseCsv('a,b\n1'), /欄位數不一致/)
  assert.throws(() => parseCsv('a,b\n"1,2'), /格式不正確/)
})

test('CSV 和 OpenAPI 的股價轉成相同格式', () => {
  const csv = parseCsv(
    '日期,證券代號,證券名稱,成交股數,成交金額,開盤價,最高價,最低價,收盤價,漲跌價差,成交筆數\n' +
      '"1151224","2330","台積電","14879244","31465122842","2100.00","2140.00","2095.00","2120.00","55.0000","48587"\n' +
      '"1151224","00625K","富邦上証+R","","","","","","","0.0000",""\n',
  )
  const api = [
    {
      Date: '1151224',
      Code: '2330',
      Name: '台積電',
      TradeVolume: '14879244',
      OpeningPrice: '2100.00',
      HighestPrice: '2140.00',
      LowestPrice: '2095.00',
      ClosingPrice: '2120.00',
      Change: '55.0000',
    },
  ]
  const tsmc = ['2330', 2100, 2140, 2095, 2120, 14879244, 55]
  assert.deepEqual(parsePrices(csv), {
    period: '2026-12-24',
    rows: [['00625K', null, null, null, null, 0, 0, 0], [...tsmc, 31465122842]],
  })
  assert.deepEqual(parsePrices(api).rows, [tsmc])
})

test('上櫃的 CSV 和 OpenAPI 轉成和上市相同的格式', () => {
  const csv = parseCsv(
    '資料日期,代號,名稱,收盤,漲跌,開盤,最高,最低,成交股數,成交金額\n' +
      '"1151224","5274","信驊","9,650.00","-970.00","10620.00","10745.00","9560.00","779000","7703705000"\n' +
      '"1151224","6231","系微","281.00","除權","289.00","299.50","269.50","3136000","893442000"\n' +
      '"1151224","00758B","復華能源債","----","---","----","----","----","0","0"\n',
  )
  const api = {
    Date: '1151224',
    SecuritiesCompanyCode: '5274',
    Close: '9650.00',
    Change: '-970.00 ',
    Open: '10620.00',
    High: '10745.00',
    Low: '9560.00',
    TradingShares: '779000',
    TransactionAmount: '7703705000',
  }
  const aspeed = ['5274', 10620, 10745, 9560, 9650, 779000, -970, 7703705000]
  assert.deepEqual(parsePrices(csv).rows, [
    ['00758B', null, null, null, null, 0, 0, 0],
    aspeed,
    // 除權息日和證交所一樣記成 0
    ['6231', 289, 299.5, 269.5, 281, 3136000, 0, 893442000],
  ])
  assert.deepEqual(parsePrices([api]).rows, [aspeed])
  const valuation = { 資料日期: '1151224', 股票代號: '1569', 本益比: 'N/A', 殖利率: '0.00', 股價淨值比: '2.90' }
  assert.deepEqual(parseValuations([valuation]).rows, [['1569', null, 2.9, 0]])
})

test('上櫃清單排除權證，保留股票、特別股和 ETF', () => {
  const codes = ['5274', '8349A', '006201', '00679B', '700001', '73001P', '020041']
  const rows = codes.map((code) => ({ SecuritiesCompanyCode: code }))
  assert.deepEqual(rows.filter(isListed).map((row) => row.SecuritiesCompanyCode), codes.slice(0, 4))
})

test('大盤指數依月份分開，類股排除主題指數並套用正負號', () => {
  const index = (date, close) => ({ 日期: date, 開盤指數: '1', 最高指數: '3', 最低指數: '1', 收盤指數: close })
  assert.deepEqual(parseIndex([index('1151231', '2'), index('1160104', '2.5')]), [
    { period: '2026-12', rows: [['2026-12-31', 1, 3, 1, 2]] },
    { period: '2027-01', rows: [['2027-01-04', 1, 3, 1, 2.5]] },
  ])
  const sector = (name, sign, percent) => ({
    日期: '1151224',
    '指數/報酬指數': name,
    收盤指數: '100',
    '漲跌(+/-)': sign,
    '漲跌百分比(%)': percent,
  })
  const others = Array.from({ length: 20 }, (_, index) => sector(`分類${index}類指數`, '+', '1'))
  const { rows } = parseSectors([
    sector('發行量加權股價指數', '+', '2.06'),
    sector('機電類指數', '+', '2.40'),
    sector('航運類指數', '-', '0.21'),
    sector('數位雲端類指數', '-', '-0.21'),
    ...others,
  ])
  assert.deepEqual(rows.slice(0, 2), [
    { name: '航運', close: 100, percent: -0.21 },
    { name: '數位雲端', close: 100, percent: -0.21 },
  ])
  assert.equal(rows.length, 22)
  assert.throws(() => parseSectors([sector('航運類指數', '-', '1')]), /可能不完整/)
})

test('除權息預告：還沒公告的金額是空的，不能當成 0 元', () => {
  const row = { 除權息日期: '1151230', 股票代號: '1707', 名稱: '葡萄王', 除權息: '除息', 每股無償配股率: '0.0', 現金增資配股率: '0' }
  assert.deepEqual(parseUpcoming([{ ...row, 現金股利: '1.90' }, { ...row, 現金股利: '尚未公告' }]), [
    { code: '1707', name: '葡萄王', date: '2026-12-30', kind: '息', cash: 1.9, stock: null, rights: null },
    { code: '1707', name: '葡萄王', date: '2026-12-30', kind: '息', cash: null, stock: null, rights: null },
  ])
})

test('日期不一致、缺少欄位或不是數字時不採用', () => {
  const row = { Date: '1151224', Code: '1', PEratio: '', PBratio: '0.64', DividendYield: '0.00' }
  assert.deepEqual(parseValuations([row]).rows, [['1', null, 0.64, 0]])
  assert.throws(() => parseValuations([row, { ...row, Date: '1151223' }]), /只有一個日期/)
  assert.throws(() => parseValuations([{ ...row, PBratio: '查詢錯誤' }]), /不是數字/)
  const { PBratio: _, ...missing } = row
  assert.throws(() => parseValuations([missing]), /找不到欄位「股價淨值比」/)
})

const revenue = (code, month, current, last, lastYear) => ({
  資料年月: month,
  公司代號: code,
  '營業收入-當月營收': current,
  '營業收入-上月營收': last,
  '營業收入-去年當月營收': lastYear,
})

test('月營收依所屬月份分開，並附上去年同月和上月', () => {
  const { current, previous } = parseRevenue([
    revenue('2330', '11601', '300', '200', '100'),
    revenue('1101', '11512', '30', '20', ''),
  ])
  assert.deepEqual(current, [
    { period: '2026-12', rows: [['1101', 30, null]] },
    { period: '2027-01', rows: [['2330', 300, 100]] },
  ])
  assert.deepEqual(previous, [
    { period: '2026-11', rows: [['1101', 20, null]] },
    { period: '2026-12', rows: [['2330', 200, null]] },
  ])
})

test('EPS 依季度分開', () => {
  const eps = (code, quarter, value) => ({
    年度: '115',
    季別: quarter,
    公司代號: code,
    '基本每股盈餘(元)': value,
  })
  assert.deepEqual(parseEps([eps('2330', '3', '78.75'), eps('1101', '2', '-0.10')]), [
    { period: '2026Q2', rows: [['1101', -0.1]] },
    { period: '2026Q3', rows: [['2330', 78.75]] },
  ])
  assert.throws(() => parseEps([eps('2330', '5', '1')]), /無法辨識的季度/)
})

test('每日資料可以重複執行，不完整時保留原本的資料', async () => {
  const day = (period, close, count = 10) => ({
    period,
    rows: Array.from({ length: 10 }, (_, index) => [
      String(1000 + index),
      ...Array(4).fill(index < count ? close : null),
      0,
      0,
    ]),
  })
  const rule = { today: '2026-12-25', minimum: 5, isFilled: (row) => row[4] !== null }
  const save = (table, overwrite = true) =>
    saveDaily(root, 'prices', table, { ...rule, overwrite })
  const closeOn = async (period) => (await readTable(root, 'prices', period)).rows[0][4]

  assert.equal(await save(day('2026-12-24', 10)), 'added')
  assert.equal(await save(day('2026-12-24', 10)), 'unchanged')
  // 備用來源晚一天，只補還沒有的日期，不蓋掉已經存好的資料
  assert.equal(await save(day('2026-12-23', 9), false), 'added')
  assert.equal(await save(day('2026-12-24', 8), false), 'unchanged')
  assert.equal(await closeOn('2026-12-24'), 10)
  assert.equal(await save(day('2026-12-24', 11)), 'updated')

  await assert.rejects(save(day('2026-12-24', 12, 8)), /資料可能不完整/)
  await assert.rejects(save(day('2026-12-25', 12, 4)), /資料可能不完整/)
  await assert.rejects(save(day('2026-12-26', 12)), /比今天還晚/)
  assert.equal(await closeOn('2026-12-24'), 11)
  assert.deepEqual(await listPeriods(root, 'prices'), ['2026-12-23', '2026-12-24'])
})

test('月營收逐檔合併，不刪除已公布的公司', async () => {
  const merge = (rows, overwrite) =>
    mergePeriod(root, 'revenue', { period: '2026-12', rows }, overwrite)
  assert.equal(await merge([['2330', 200, null]], false), 'added')
  assert.equal(await merge([['1101', 30, 20]], true), 'updated')
  assert.equal(await merge([['2330', 201, 100]], true), 'updated')
  assert.equal(await merge([['2330', 999, null]], false), 'unchanged')
  assert.deepEqual((await readTable(root, 'revenue', '2026-12')).rows, [
    ['1101', 30, 20],
    ['2330', 201, 100],
  ])
})

test('轉成一檔股票一個檔，並移除不再需要的檔案', async () => {
  const output = join(root, 'site')
  const stocks = await collectStocks(root)
  await buildStockFiles(stocks, output)
  await writeFile(join(output, '9999.json'), '{}')
  await buildStockFiles(stocks, output)
  assert.equal((await readdir(output)).length, 12)
  assert.deepEqual(JSON.parse(await readFile(join(output, '2330.json'), 'utf8')), {
    prices: [],
    valuations: [],
    revenue: [['2026-12', 201, 100]],
    eps: [],
  })
  await assert.rejects(buildStockFiles(new Map(), output), /沒有累積的資料/)
})

test('合併幾個資料夾：前面的優先，欄位較多的取代較少的', async () => {
  const [branch, local] = [join(root, 'branch'), join(root, 'local')]
  const day = (code, close, ...amount) => [code, close, close, close, close, 1, 0, ...amount]
  const rule = { today: '2026-12-31', minimum: 1, isFilled: () => true, overwrite: true }
  const put = (folder, period, rows) => saveDaily(folder, 'prices', { period, rows }, rule)
  await put(branch, '2026-12-24', [day('2330', 10)])
  await put(local, '2026-12-23', [day('2330', 9)])
  await put(local, '2026-12-24', [day('2330', 10, 500)])
  await put(join(local, 'tpex'), '2026-12-24', [day('5274', 7)])
  const stocks = await collectStocks(branch, local)
  assert.deepEqual(stocks.get('2330').prices.map(([date, , , , close, , , amount]) => [date, close, amount]), [
    ['2026-12-23', 9, undefined],
    ['2026-12-24', 10, 500],
  ])
  assert.equal(stocks.get('5274').prices.length, 1)
})

test('最新報價取最後一個有成交的日子，沒有成交過的股票不列出', () => {
  const file = (prices) => ({ prices, valuations: [], revenue: [], eps: [] })
  const stocks = new Map([
    [
      '1101',
      file([
        ['2026-12-23', 24, 24, 24, 24, 1000, 0.5, 24500],
        ['2026-12-24', null, null, null, null, 0, 0],
      ]),
    ],
    ['9999', file([['2026-12-24', null, null, null, null, 0, 0]])],
  ])
  assert.deepEqual(buildQuotes(stocks), { 1101: ['2026-12-23', 24, 0.5, 1000, 24500] })
})

test('只累積一天時，用官方除權息名單分辨平盤和沒有參考價', async () => {
  const folder = join(root, 'first-day')
  const day = (code, change) => [code, 10, 10, 10, 10, 1, change, 10]
  const rule = { today: '2026-12-31', minimum: 1, isFilled: () => true, overwrite: true }
  const put = (period, rows) => saveDaily(folder, 'prices', { period, rows }, rule)
  const upcoming = [
    { code: '6231', date: '2026-12-24' },
    { code: '1268', date: '2026-12-28' },
  ]
  await put('2026-12-24', [day('1264', 1), day('1268', 0), day('6231', 0)])
  const flat = await findFirstDayFlat([join(root, 'missing'), folder], upcoming)
  assert.deepEqual(flat, ['1268'])
  const quotes = buildQuotes(await collectStocks(folder), new Set(flat))
  assert.deepEqual(Object.values(quotes).map(([, , change]) => change), [1, 0, null])
  // 有前一天可以比較後，改用收盤價判斷
  await put('2026-12-28', [day('1264', 0), day('1268', 0), day('6231', 0)])
  assert.deepEqual(await findFirstDayFlat([folder], upcoming), [])
})
