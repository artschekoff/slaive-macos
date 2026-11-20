import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveTheme, applyTheme, watchSystemTheme, THEME_PREFERENCES } from './theme.ts'

test('system follows the operating system', () => {
  assert.equal(resolveTheme('system', true), 'dark')
  assert.equal(resolveTheme('system', false), 'light')
})

test('explicit preference wins over the system', () => {
  assert.equal(resolveTheme('dark', false), 'dark')
  assert.equal(resolveTheme('light', true), 'light')
})

test('applyTheme writes data-theme only for an explicit preference', () => {
  const calls: string[] = []
  const root = {
    setAttribute: (n: string, v: string) => calls.push(`set ${n}=${v}`),
    removeAttribute: (n: string) => calls.push(`remove ${n}`),
  }
  applyTheme(root, 'dark')
  applyTheme(root, 'system')
  assert.deepEqual(calls, ['set data-theme=dark', 'remove data-theme'])
})

test('three preferences, system first', () => {
  assert.deepEqual([...THEME_PREFERENCES], ['system', 'light', 'dark'])
})

test('watchSystemTheme reacts to the system flipping, and unsubscribes', () => {
  let handler: (() => void) | null = null
  const mql = {
    addEventListener: (_t: 'change', h: () => void) => { handler = h },
    removeEventListener: (_t: 'change', h: () => void) => { if (handler === h) handler = null },
  }
  let fired = 0
  const stop = watchSystemTheme(mql, () => { fired += 1 })
  handler!()
  assert.equal(fired, 1)
  stop()
  assert.equal(handler, null)
})
