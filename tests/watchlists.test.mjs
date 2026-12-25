import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseWatchlists } from '../src/lib/watchlists.ts'

test('沒有存過或內容損毀時使用預設清單', () => {
  const lists = parseWatchlists(undefined)
  assert.ok(lists.tw[0].codes.includes('2330'))
  assert.deepEqual(parseWatchlists({ tw: 'x', us: [{ id: 1 }], active: null }), lists)
})

test('保留有效的清單，目前的清單不存在時改用第一個', () => {
  const saved = {
    tw: [{ id: 'a', name: '存股', codes: ['2881', 5] }, { name: '沒有編號' }],
    us: [],
    active: { tw: 'b' },
  }
  const lists = parseWatchlists(saved)
  assert.deepEqual(lists.tw, [{ id: 'a', name: '存股', codes: ['2881'] }])
  assert.equal(lists.active.tw, 'a')
  assert.ok(lists.us.length > 0)
})
