import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { parseSettings } from '../src/lib/settings.ts'
import { resolveTheme } from '../src/lib/theme.ts'

test('設定缺少或不認得時使用預設值', () => {
  const defaults = parseSettings(undefined)
  assert.deepEqual(
    [defaults.months, defaults.upDown, defaults.theme, defaults.dividends, defaults.adjusted],
    [6, 'red-up', 'system', true, false],
  )
  assert.deepEqual(parseSettings({ months: 7, upDown: 'x', theme: 5, indicators: ['kd', 'x'] }), {
    ...defaults,
    indicators: ['kd'],
  })
  assert.equal(parseSettings({ months: 12, theme: 'dark' }).theme, 'dark')
})

test('主題跟隨系統，也可以固定', () => {
  assert.equal(resolveTheme('system', true), 'dark')
  assert.equal(resolveTheme('system', false), 'light')
  assert.equal(resolveTheme('light', true), 'light')
  assert.equal(resolveTheme('dark', false), 'dark')
})

test('深色模式定義了所有淺色模式的顏色', async () => {
  const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8')
  const namesIn = (start) => {
    const block = css.slice(css.indexOf(start), css.indexOf('}', css.indexOf(start)))
    // 直接寫出顏色的才需要深色版，引用其他變數的會自動跟著改
    return [...block.matchAll(/(--[\w-]+): (?:#|rgb)/g)].map(([, name]) => name)
  }
  const light = namesIn(':root {')
  assert.ok(light.length > 30)
  assert.deepEqual(namesIn(":root[data-theme='dark'] {").sort(), light.sort())
})
