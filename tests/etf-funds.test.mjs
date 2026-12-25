import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  createEtfFacts,
  parseFees,
  parseFundList,
  parseHoldings,
  parseNavs,
} from '../scripts/etf-funds.ts'
import { premiumOn } from '../src/lib/etfFacts.ts'
import { describeTwEtf } from '../src/lib/etfText.ts'

const table = (...rows) =>
  `<table>${rows.map((cells) => `<tr>${cells.map((cell) => `<td class="x">${cell}</td>`).join('')}</tr>`).join('')}</table>`
const NAME = '元大台灣卓越50基金'
const nav = (code, value, type = 'AH11') => [type, 'A5', '元大投信', code, '98764389', `${NAME} (警語)`, 'TWD', value, '86.96', '2.12']
const fee = (type, id) => [
  type, id, NAME,
  ...['1,000', '0.01%', '2,000', '0.03%', '500', '0.01%', '9', '0.11%', '9', '0.03%', '0', '0.00%', '9', '0.05%', '9', '0.22%'],
]
const HOLDINGS = table(
  ['基金名稱', '名次'],
  [`${NAME}(警語)`, '1', '國內上市', '2330', '台積電', '1', '&nbsp;', '&nbsp;', '0', '59.67'],
  ['2', '國內上市', '2454', '聯發科', '1', '&nbsp;', '&nbsp;', '0', '6.30'],
  ['別檔基金', '1', '國內上市', '2317', '鴻海', '1', '', '', '0', '5'],
)

test('公會的表格只留 ETF，數字去掉逗號和百分比', () => {
  assert.deepEqual(parseNavs(table(nav('0050', '89.08'), nav('T05', '10', 'AA1'), nav('0051', ''))), [
    { code: '0050', id: '98764389', name: `${NAME} (警語)`, type: 'AH11', currency: 'TWD', nav: 89.08, previous: 86.96 },
  ])
  assert.deepEqual(parseFees(table(fee('AH11', '98764389'), fee('AA1', '1'))), {
    98764389: { manage: 0.11, custody: 0.03, other: 0.05, trading: 0.03, total: 0.22 },
  })
  assert.deepEqual(parseHoldings(HOLDINGS)[NAME], [
    { kind: '國內上市', code: '2330', name: '台積電', percent: 59.67 },
    { kind: '國內上市', code: '2454', name: '聯發科', percent: 6.3 },
  ])
  const list = parseFundList([
    { 基金代號: '0050', '標的指數/追蹤指數名稱': '臺灣50指數', 上市日期: '0920630', '發行單位數/轉換數': '100' },
  ])
  assert.deepEqual(list['0050'], { index: '臺灣50指數', started: '2003-06-30', units: 100 })
})

test('折溢價用淨值那一天的收盤價，沒有股價或投資國外時不計算', () => {
  const prices = [{ date: '2026-12-23', close: 100 }, { date: '2026-12-24', close: 110 }]
  const fact = { date: '2026-12-23', nav: 80, isForeign: false }
  assert.equal(premiumOn(prices, fact), 25)
  assert.equal(premiumOn(prices, { ...fact, date: '2026-12-22' }), null)
  assert.equal(premiumOn(prices, { ...fact, isForeign: true }), null)
})

test('採用最近一天的淨值，存檔後不重複查詢，持股對應到同一檔基金', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'stock-lens-etf-'))
  const sent = []
  const page = '<input type="hidden" name="__VIEWSTATE" id="v" value="state" /><select name="a$ddlQ_YM"><option value="202610">x</option><option value="202611">y</option></select>'
  const facts = createEtfFacts({
    folder,
    now: () => Date.parse('2026-12-25T14:00:00Z'),
    wait: async () => {},
    fetch: async (url, { body } = {}) => {
      const get = (name) => body?.get(`ctl00$ContentPlaceHolder1$${name}`)
      sent.push([url.split('/').at(-1), get('txtQ_Date') ?? get('ddlQ_YM') ?? get('ddlQ_Y')])
      if (url.includes('t187ap47')) return new Response('[]')
      if (!body) return new Response(page)
      assert.equal(body.get('__VIEWSTATE'), 'state')
      if (url.includes('IN2106')) return new Response(get('txtQ_Date') === '20261224' ? table(nav('0050', '89.08')) : '')
      if (url.includes('IN2211')) return new Response(page + table(fee('AH11', '98764389')))
      return new Response(HOLDINGS)
    },
  })
  const result = await facts.nav('0050')
  assert.deepEqual([result.date, result.nav, result.info], ['2026-12-24', 89.08, null])
  assert.equal(result.isForeign, false)
  const details = await facts.details('0050')
  assert.equal(details.fees.year, 2025)
  assert.equal(details.holdings.month, '2026-11')
  assert.equal(details.holdings.rows.length, 2)
  const count = sent.length
  await facts.nav('0050')
  await facts.details('0050')
  assert.equal(sent.length, count)
  await assert.rejects(facts.nav('2330'), /代號格式/)
  await assert.rejects(facts.nav('0099'), /沒有這檔/)

  const lines = describeTwEtf(result, details, [{ date: '2026-12-24', close: 89.25 }]).join('\n')
  assert.match(lines, /折溢價 \+0\.19%/)
  assert.match(lines, /2025 年總費用率 0\.22%/)
  assert.match(lines, /台積電（2330） 59\.67%/)
  await rm(folder, { recursive: true })
})
