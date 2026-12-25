import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createFinmindCache, expectedDate, isRestated } from '../scripts/finmind-cache.ts'
import { isLocalRequest } from '../scripts/local-service.ts'

const HOUR = 3_600_000
let folder
before(async () => {
  folder = await mkdtemp(join(tmpdir(), 'stock-lens-'))
})
after(() => rm(folder, { recursive: true }))

const free = { waitTime: () => 0, record() {}, block() {} }

/** 每次測試用不同的資料夾，並記錄送出的查詢 */
function service(name, respond, usage = free) {
  let time = Date.parse('2026-12-24T12:00:00Z')
  const sent = []
  const read = createFinmindCache({
    folder: join(folder, name),
    usage,
    now: () => time,
    fetch: async (url) => {
      const query = Object.fromEntries(new URL(url).searchParams)
      sent.push(query)
      return respond(query, sent.length)
    },
  })
  return { read, sent, wait: (hours) => (time += hours * HOUR) }
}
const ok = (rows) => new Response(JSON.stringify({ data: rows }))
const days = (...dates) => dates.map((date) => ({ date, Close: 1, Adj_Close: 1 }))

test('只接受這台電腦、同一個網站發出的連線', () => {
  const request = (address, headers) => ({ socket: { remoteAddress: address }, headers })
  const host = 'localhost:5173'
  assert.equal(isLocalRequest(request('::1', { host })), true)
  assert.equal(isLocalRequest(request('127.0.0.1', { host, 'sec-fetch-site': 'same-origin' })), true)
  assert.equal(isLocalRequest(request('192.168.1.5', { host })), false)
  assert.equal(isLocalRequest(request('::1', { host: 'evil.example' })), false)
  assert.equal(isLocalRequest(request('::1', { host, 'sec-fetch-site': 'cross-site' })), false)
})

test('只查詢允許的資料種類和格式正確的代號', async () => {
  const { read, sent } = service('rules', () => ok([]))
  await assert.rejects(read('TaiwanStockNews', '2330', '2026-01-01'), /不支援/)
  await assert.rejects(read('TaiwanStockPrice', '../secret', '2026-01-01'), /代號格式/)
  await assert.rejects(read('TaiwanStockPrice', '', '2026-01-01'), /代號格式/)
  // 大盤和類股指數的代號有小寫字母，只允許清單裡的
  await assert.rejects(read('TaiwanStockPrice', 'Unknown', '2026-01-01'), /代號格式/)
  await assert.rejects(read('TaiwanStockPER', 'TPEx', '2026-01-01'), /代號格式/)
  await assert.rejects(read('TaiwanStockPrice', '2330', 'yesterday'), /日期格式/)
  assert.equal(sent.length, 0)
})

test('結果存檔後不重複查詢，需要更早的資料時才重查', async () => {
  const { read, sent } = service('reuse', ({ start_date: start }) =>
    ok(days('2025-01-02', '2026-12-23', '2026-12-24').filter(({ date }) => date >= start)),
  )
  // 同時要求相同的資料，只查詢一次
  await Promise.all([
    read('TaiwanStockPrice', '2330', '2026-01-01'),
    read('TaiwanStockPrice', '2330', '2026-01-01'),
  ])
  assert.equal(sent.length, 1)
  assert.equal((await read('TaiwanStockPrice', '2330', '2026-12-24')).rows.length, 1)
  assert.equal(sent.length, 1)
  assert.equal((await read('TaiwanStockPrice', '2330', '2024-01-01')).rows.length, 3)
  assert.deepEqual(sent.map((query) => query.start_date), ['2026-01-01', '2024-01-01'])
})

test('最新資料已經存好時，過了時限也不查詢；有新的交易日才接著查', async () => {
  const { read, sent, wait } = service('daily', ({ start_date: start }) =>
    ok(days('2026-12-23', '2026-12-24', '2026-12-28').filter(({ date }) => date >= start).slice(0, 2)),
  )
  await read('TaiwanStockPrice', '2330', '2026-12-01')
  // 12-25 早上，最新應該是 12-24
  wait(12)
  await read('TaiwanStockPrice', '2330', '2026-12-01')
  assert.equal(sent.length, 1)
  // 12-28（週一）晚上
  wait(24 * 3 + 6)
  const { rows } = await read('TaiwanStockPrice', '2330', '2026-12-01')
  assert.deepEqual(rows.map(({ date }) => date), ['2026-12-23', '2026-12-24', '2026-12-28'])
  assert.deepEqual(sent.at(-1).start_date, '2026-12-24')
})

test('應有資料的日期會避開週末，並考慮時區', () => {
  const taipei = { timeZone: 'Asia/Taipei', hour: 18 }
  const newYork = { timeZone: 'America/New_York', hour: 21 }
  const at = (text) => Date.parse(text)
  assert.equal(expectedDate(taipei, at('2026-12-24T17:00+08:00')), '2026-12-23')
  assert.equal(expectedDate(taipei, at('2026-12-24T18:00+08:00')), '2026-12-24')
  assert.equal(expectedDate(taipei, at('2026-12-28T09:00+08:00')), '2026-12-25')
  assert.equal(expectedDate(newYork, at('2026-12-24T09:00+08:00')), '2026-12-22')
  assert.equal(expectedDate(newYork, at('2026-12-24T10:30+08:00')), '2026-12-23')
})

test('美股還原價重算後要重新下載整段，不能接在舊資料後面', async () => {
  const row = (date, close, adjusted) => ({ date, Close: close, Adj_Close: adjusted })
  assert.equal(isRestated([row('2026-12-22', 10, 10)], [row('2026-12-22', 10, 10.0000001)]), false)
  assert.equal(isRestated([row('2026-12-22', 10, 10)], [row('2026-12-22', 10, 9.8)]), true)

  let dividendPaid = false
  const { read, sent, wait } = service('restated', () =>
    ok(dividendPaid ? [row('2026-12-22', 10, 9.8), row('2026-12-28', 11, 11)] : [row('2026-12-22', 10, 10)]),
  )
  await read('USStockPrice', 'AAPL', '2026-01-01')
  dividendPaid = true
  wait(24 * 6)
  const { rows } = await read('USStockPrice', 'AAPL', '2026-01-01')
  assert.deepEqual(rows.map((item) => item.Adj_Close), [9.8, 11])
  assert.equal(sent.length, 3)
  assert.ok(sent.every((query, index) => index === 1 || query.start_date === '1980-01-01'))
})

test('次數用完時改用存檔並說明，沒有存檔才回報錯誤', async () => {
  let blocked = 0
  const usage = { waitTime: () => (blocked ? 30 * 60_000 : 0), record() {}, block: () => (blocked += 1) }
  const { read, sent, wait } = service(
    'limit',
    (_, count) => (count === 1 ? ok(days('2026-12-23')) : new Response('{}', { status: 402 })),
    usage,
  )
  await read('TaiwanStockPrice', '2330', '2026-12-01')
  wait(24)
  const stale = await read('TaiwanStockPrice', '2330', '2026-12-01')
  assert.equal(stale.rows.length, 1)
  assert.match(stale.problem, /已用完/)
  assert.equal(blocked, 1)
  // 被限制之後不再送出查詢
  await assert.rejects(read('TaiwanStockPrice', '2317', '2026-12-01'), /約 30 分鐘後恢復/)
  assert.equal(sent.length, 2)
})
