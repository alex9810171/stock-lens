import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { fetchDailyPrices, parseDailyPrices } from '../src/lib/finmind.ts'

const row = (date, close, spread, overrides = {}) => ({
  date,
  open: close,
  max: close,
  min: close,
  close,
  spread,
  Trading_Volume: 1000,
  ...overrides,
})

test('略過沒有成交價的日子', () => {
  const prices = parseDailyPrices([
    row('2024-10-29', 10, 0.5),
    row('2024-10-30', 0, 0, { Trading_Volume: 4 }),
    row('2024-10-31', 10, 0),
  ])
  assert.deepEqual(
    prices.map(({ date, change }) => [date, change]),
    [
      ['2024-10-29', 0.5],
      ['2024-10-31', 0],
    ],
  )
})

test('除息日不當成平盤', () => {
  const [, exDividend] = parseDailyPrices([row('2026-12-09', 2120, 10), row('2026-12-10', 2110, 0)])
  assert.equal(exDividend.change, null)
})

test('股票分割日保留和參考價相比的漲跌', () => {
  const [, split] = parseDailyPrices([row('2025-06-10', 188.65, 1), row('2025-06-18', 47.57, 0.41)])
  assert.equal(split.change, 0.41)
})

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})
const load = (code) => fetchDailyPrices(code, '2026-01-01', new AbortController().signal)

test('查詢失敗時顯示中文原因', async () => {
  globalThis.fetch = async () => new Response('{}', { status: 402 })
  await assert.rejects(load('T1'), /查詢次數已用完/)
  globalThis.fetch = async () => new Response('{}', { status: 500 })
  await assert.rejects(load('T1'), /HTTP 500/)
  globalThis.fetch = async () => new Response('{}')
  await assert.rejects(load('T1'), /格式不正確/)
  globalThis.fetch = async () => {
    throw new TypeError('Failed to fetch')
  }
  await assert.rejects(load('T1'), /無法連線到 FinMind/)
})

test('查過的股票不重複查詢，沒有資料的結果不保留', async () => {
  let calls = 0
  let data = []
  globalThis.fetch = async () => {
    calls += 1
    return new Response(JSON.stringify({ data }))
  }
  assert.deepEqual(await load('T2'), [])
  data = [row('2026-12-24', 10, 0.5)]
  assert.equal((await load('T2')).length, 1)
  assert.equal((await load('T2')).length, 1)
  assert.equal(calls, 2)
})
