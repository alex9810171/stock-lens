import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { buildStockFiles } from '../scripts/build-stock-files.ts'
import { parseCsv } from '../scripts/csv.ts'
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
    rows: [['00625K', null, null, null, null, 0, 0], tsmc],
  })
  assert.deepEqual(parsePrices(api).rows, [tsmc])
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
  await buildStockFiles(root, output)
  await writeFile(join(output, '9999.json'), '{}')
  assert.equal(await buildStockFiles(root, output), 12)
  assert.equal((await readdir(output)).length, 12)
  assert.deepEqual(JSON.parse(await readFile(join(output, '2330.json'), 'utf8')), {
    prices: [],
    valuations: [],
    revenue: [['2026-12', 201, 100]],
    eps: [],
  })
  await assert.rejects(buildStockFiles(join(root, 'nothing'), output), /沒有累積的資料/)
})
