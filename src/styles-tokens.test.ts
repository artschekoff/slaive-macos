import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findColorLiterals, findDeclarations } from './css-tokens.ts'

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')

const TOKENS = [
  '--bg', '--bg-raised', '--bg-sunken',
  '--fill', '--fill-hover', '--fill-active', '--fill-selected',
  '--ink', '--ink-2', '--ink-3',
  '--solid', '--solid-hover', '--solid-active', '--solid-ink',
  '--line', '--line-strong', '--shadow-window', '--shadow-card',
  '--rec', '--danger', '--scrim',
]

function block(re: RegExp): string {
  const m = css.match(re)
  assert.ok(m, `нет блока ${re}`)
  return m![0]
}

test('every colour token is defined in the light block', () => {
  const light = block(/:root\s*\{[^}]*\}/)
  for (const t of TOKENS) assert.match(light, new RegExp(`${t}\\s*:`), t)
})

test('every colour token is redefined in both dark blocks', () => {
  const media = block(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?\n\}/)
  const manual = block(/:root\[data-theme="dark"\]\s*\{[^}]*\}/)
  for (const t of TOKENS) {
    assert.match(media, new RegExp(`${t}\\s*:`), `${t} в media`)
    assert.match(manual, new RegExp(`${t}\\s*:`), `${t} в data-theme`)
  }
})

test('the dark media block does not fight a manual light choice', () => {
  const media = block(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?\n\}/)
  assert.match(media, /:root:not\(\[data-theme="light"\]\)/)
})

// Ещё не переведённые области. Список сужается задачами 6–8 и в задаче 9
// исчезает совсем.
const NOT_YET = [
  '.main-window', '.mw-', '.history', '.menu', '.recent',
  '.settings', '.setup', '.model', '.nav-', '.check-row', '.role-card',
  '.slider', '.download', '.dictionary', '.ai-host', '.hint', '.err', '.ok',
  '.row-with-button', '.replace-row', '.hotkey-capture', '.disk-usage',
]

test('the chassis, the buttons and the panel carry no literal colours', () => {
  assert.deepEqual(findColorLiterals(css, { ignore: [':root', ...NOT_YET] }), [])
})

test('the chassis paints its own background — the window is transparent', () => {
  const chassis = css.match(/\.chassis\s*\{[^}]*\}/)![0]
  assert.match(chassis, /background:\s*var\(--bg\)/)
})

test('no blur anywhere', () => {
  assert.deepEqual(findDeclarations(css, 'backdrop-filter'), [])
  assert.deepEqual(findDeclarations(css, '-webkit-backdrop-filter'), [])
})

test('live numbers do not jitter', () => {
  for (const sel of ['.slider-value', '.nav-download-percent']) {
    const rule = css.match(new RegExp(`\\${sel}\\s*\\{[^}]*\\}`))
    assert.ok(rule, `нет правила ${sel}`)
    assert.match(rule![0], /font-variant-numeric:\s*tabular-nums/, sel)
  }
})
