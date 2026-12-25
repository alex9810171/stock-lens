import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readKeys } from '../scripts/env.ts'
import { askGemini, MODELS, readAnswer } from '../scripts/gemini.ts'
import { parseAnswer, splitBold } from '../src/lib/answerText.ts'
import { withHistory } from '../src/lib/askAi.ts'

const answered = (text) =>
  new Response(
    JSON.stringify({
      steps: [
        { type: 'thought', signature: 'x' },
        { type: 'model_output', content: [{ type: 'text', text }] },
      ],
    }),
  )
const failed = (status, message = '') => new Response(JSON.stringify({ error: { message } }), { status })

/** 依序回傳準備好的結果，並記下送出的內容 */
function service(...responses) {
  const sent = []
  return {
    sent,
    fetch: async (url, options) => {
      sent.push({ url, headers: options.headers, body: JSON.parse(options.body) })
      return responses.shift()
    },
  }
}

test('key 從 .env 讀取，空白當成沒有設定', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'stock-lens-env-'))
  const file = join(folder, '.env')
  await writeFile(file, '# 說明\nGEMINI_API_KEY="abc"\nGEMINI_MODEL=\nALPHA_VANTAGE_KEY=  \n')
  assert.deepEqual(await readKeys(file), { gemini: 'abc', geminiModel: undefined, alphaVantage: undefined })
  assert.equal((await readKeys(join(folder, 'missing'))).gemini, undefined)
  await rm(folder, { recursive: true })
})

test('只取回答的文字，不把對話存在 Google', async () => {
  const { sent, fetch } = service(answered('結論'))
  assert.deepEqual(await askGemini('問題', { key: 'k', fetch }), { text: '結論', model: MODELS[0] })
  assert.equal(sent[0].body.store, false)
  assert.equal(sent[0].headers['x-goog-api-key'], 'k')
  assert.ok(!sent[0].url.includes('k='), 'key 不能放在網址')
  assert.equal(readAnswer({}), '')
})

test('次數用完或忙線時改用小模型，指定模型時不更換', async () => {
  const busy = service(failed(429), answered('好'))
  assert.equal((await askGemini('問題', { key: 'k', fetch: busy.fetch })).model, MODELS[1])
  const all = service(failed(429), failed(429))
  await assert.rejects(askGemini('問題', { key: 'k', fetch: all.fetch }), /次數用完/)
  const fixed = service(failed(429))
  await assert.rejects(askGemini('問題', { key: 'k', model: 'x', fetch: fixed.fetch }), /次數用完/)
  assert.equal(fixed.sent.length, 1)
})

test('key 有問題時不換模型，訊息說明怎麼處理', async () => {
  const wrong = service(failed(400, 'API key not valid. Please pass a valid API key.'))
  await assert.rejects(askGemini('問題', { key: 'secret', fetch: wrong.fetch }), (error) => {
    assert.match(error.message, /GEMINI_API_KEY/)
    assert.ok(!error.message.includes('secret'))
    return true
  })
  assert.equal(wrong.sent.length, 1)
  const none = service()
  await assert.rejects(askGemini('問題', { key: undefined, fetch: none.fetch }), /還沒有設定/)
  await assert.rejects(askGemini(' ', { key: 'k', fetch: none.fetch }), /沒有問題/)
  await assert.rejects(askGemini('長'.repeat(100_001), { key: 'k', fetch: none.fetch }), /太長/)
  assert.equal(none.sent.length, 0)
})

test('追問時附上先前的問答', () => {
  assert.equal(withHistory('新問題', []), '新問題')
  const text = withHistory('新問題', [{ question: 'Q1', answer: 'A1' }])
  assert.ok(text.startsWith('新問題') && text.includes('問：Q1\n答：A1'))
})

test('回答只排版段落、條列和粗體', () => {
  assert.deepEqual(parseAnswer('## 結論\n股價**上漲**\n第二行\n\n- 甲\n* 乙\n1. 丙\n\n結尾'), [
    { kind: 'text', lines: ['**結論**', '股價**上漲**', '第二行'] },
    { kind: 'list', lines: ['甲', '乙', '丙'] },
    { kind: 'text', lines: ['結尾'] },
  ])
  assert.deepEqual(splitBold('股價**上漲**了'), ['股價', '上漲', '了'])
})
