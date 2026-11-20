import test from 'node:test'
import assert from 'node:assert/strict'
import { applyTheme, THEME_PREFERENCES } from './theme.ts'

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
