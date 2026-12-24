import assert from 'node:assert/strict'
import { test } from 'node:test'
import { SUGGESTIONS } from '../src/lib/questions.ts'
import { parseRoute, routeTo, VIEWS } from '../src/lib/route.ts'

test('網址記錄股票代號和功能', () => {
  assert.deepEqual(parseRoute(''), { code: '2330', view: 'overview' })
  assert.deepEqual(parseRoute('#00400a'), { code: '00400A', view: 'overview' })
  assert.deepEqual(parseRoute('#2317/eps'), { code: '2317', view: 'eps' })
  assert.deepEqual(parseRoute('#2317/unknown'), { code: '2317', view: 'overview' })
  for (const { id } of VIEWS) {
    assert.deepEqual(parseRoute(routeTo('2317', id)), { code: '2317', view: id })
  }
})

test('每個功能都有不重複的建議問題', () => {
  for (const { id } of VIEWS) {
    const labels = SUGGESTIONS[id].map(({ label }) => label)
    assert.ok(labels.length >= 2, id)
    assert.equal(new Set(labels).size, labels.length, id)
  }
})
