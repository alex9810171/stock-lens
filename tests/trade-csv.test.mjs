import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CSV_COLUMNS, CSV_TEMPLATE, parseDate, parseTable, previewCsv } from '../src/lib/tradeCsv.ts'

let id = 0
const known = new Set(['2330', '0050', '00878', 'AAPL', '6488'])
const context = (extra = {}) => ({
  today: '2026-12-25',
  fees: { discount: 1, minimum: 20 },
  isKnown: (code) => known.has(code),
  rateOn: () => 32,
  newId: () => String((id += 1)),
  existing: [],
  ...extra,
})
const csv = (...lines) => [CSV_COLUMNS.join(','), ...lines].join('\n')
const preview = (lines, extra) => previewCsv(csv(...lines), context(extra))
const problemsOf = (line, extra) => preview([line], extra).rows[0].problems.join('；')

test('範本可以直接匯入，每一種交易都看得懂', () => {
  const { rows, valid } = previewCsv(CSV_TEMPLATE, context({ today: '2027-01-01' }))
  assert.deepEqual(rows.map(({ problems }) => problems), [[], [], [], [], [], []])
  assert.deepEqual(valid.map(({ kind }) => kind), ['buy', 'buy', 'sell', 'cash', 'stock', 'split'])
  assert.deepEqual(valid[1], { ...valid[1], code: 'AAPL', shares: 10, price: 250.5, fee: 1, tax: 0, rate: 31.5 })
  assert.equal(valid[3].amount, 2500)
  assert.equal(valid[5].ratio, 4)
})

test('分隔符號、引號、千分位和換行', () => {
  assert.deepEqual(parseTable('\uFEFFa,b\r\n"1,000","說""明"" x"\r\n\r\n'), [['a', 'b'], ['1,000', '說"明" x']])
  assert.deepEqual(parseTable('a\tb\n1\t2'), [['a', 'b'], ['1', '2']])
  assert.deepEqual(parseTable('a;b\n1;2'), [['a', 'b'], ['1', '2']])
  const [row] = preview(['2026/1/5,2330,買,"1,000",1050']).rows
  assert.deepEqual([row.trade.date, row.trade.shares], ['2026-01-05', 1000])
})

test('日期接受幾種寫法，不存在的日期視為錯誤', () => {
  assert.equal(parseDate('2026/1/5'), '2026-01-05')
  assert.equal(parseDate('115/01/05'), '2026-01-05')
  assert.equal(parseDate('2026年1月5日'), '2026-01-05')
  assert.equal(parseDate('2026-02-30'), null)
  assert.equal(parseDate('1/5/2026'), null)
})

test('留空的手續費、稅和匯率自動補上，並說明補了什麼', () => {
  const { rows } = preview(['2026-01-05,2330,買進,1000,1050', '2026-02-05,2330,賣出,1000,1100', '2026-01-05,AAPL,買進,1,200'])
  assert.deepEqual([rows[0].trade.fee, rows[0].trade.tax], [1496, 0])
  assert.deepEqual([rows[1].trade.fee, rows[1].trade.tax], [1567, 3300])
  assert.equal(rows[2].trade.rate, 32)
  assert.match(rows[1].notes.join(), /手續費用 1567,交易稅用 3300/)
  assert.match(rows[2].notes.join(), /匯率用 32/)
  // 填 0 代表真的沒有手續費，不能自動改掉
  assert.equal(preview(['2026-01-05,2330,買進,1000,1050,0']).rows[0].trade.fee, 0)
})

test('Excel 去掉開頭 0 的代號會還原', () => {
  const { rows } = preview(['2026-01-05,50,買進,1000,60', '2026-01-05,878,買進,1000,20'])
  assert.deepEqual(rows.map(({ trade }) => trade.code), ['0050', '00878'])
  assert.match(rows[0].notes[0], /50 當成 0050/)
})

test('有問題的列說明原因，不會匯入', () => {
  assert.match(problemsOf('2026-13-05,2330,買進,1000,1050'), /日期.*看不懂/)
  assert.match(problemsOf('2027-01-05,2330,買進,1000,1050'), /比今天晚/)
  assert.match(problemsOf(',2330,買進,1000,1050'), /沒有填日期/)
  assert.match(problemsOf('2026-01-05,,買進,1000,1050'), /沒有填代號/)
  assert.match(problemsOf('2026-01-05,2330,借券,1000,1050'), /種類「借券」看不懂/)
  assert.match(problemsOf('2026-01-05,2330,買進,,1050'), /買進要填股數/)
  assert.match(problemsOf('2026-01-05,2330,買進,1000,'), /買進要填價格/)
  assert.match(problemsOf('2026-01-05,2330,買進,一千,1050'), /股數「一千」不是有效的數字/)
  assert.match(problemsOf('2026-01-05,2330,買進,-5,1050'), /股數「-5」不是有效的數字/)
  assert.match(problemsOf('2026-01-05,2330,現金股利'), /現金股利要填股利總額/)
  assert.match(problemsOf('2026-01-05,AAPL,買進,1,200', { rateOn: () => undefined }), /查不到當天的匯率/)
  // 清單沒有的代號只提醒，可能是剛上市
  const [row] = preview(['2026-01-05,9999,買進,1000,10']).rows
  assert.ok(row.trade && row.notes.some((note) => note.includes('清單裡沒有')))
})

test('賣出超過持股、和已有的交易重複時不匯入，其他列不受影響', () => {
  const lines = [
    '2026-01-05,2330,賣出,500,1100',
    '2026-01-05,2330,買進,1000,1050',
    '2026-03-05,2330,賣出,600,1100',
    '2026-02-05,0050,買進,10,60',
  ]
  const { rows, valid } = preview(lines)
  // 同一天先買後賣；第二次賣出時只剩 500 股
  assert.deepEqual(rows.map(({ trade }) => trade !== undefined), [true, true, false, true])
  assert.match(rows[2].problems[0], /只有 500 股，不能賣出 600 股/)
  assert.equal(valid.length, 3)

  const again = preview([lines[1]], { existing: valid })
  assert.match(again.rows[0].problems[0], /完全相同/)
  // 原本就有的持股可以賣
  assert.equal(preview(['2026-06-05,2330,賣出,500,1100'], { existing: valid }).valid.length, 1)
})

test('標題不對或沒有內容時整份拒絕', () => {
  assert.throws(() => previewCsv('date,code\n1,2', context()), /找不到「日期、代號、種類」/)
  assert.throws(() => previewCsv(CSV_COLUMNS.join(','), context()), /沒有交易/)
})
