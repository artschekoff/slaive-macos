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

test('no literal colours outside the token blocks', () => {
  assert.deepEqual(findColorLiterals(css, { ignore: [':root'] }), [])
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

test('only two colour tokens are ever used', () => {
  const used = [...css.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1])
  const colourish = used.filter((v) => /^--(rec|danger|green|yellow|warn|success|blue|accent)/.test(v))
  assert.deepEqual([...new Set(colourish)].sort(), ['--danger', '--rec'])
})

test('no green and no yellow survive in the token blocks', () => {
  const roots = css.match(/:root[^{]*\{[^}]*\}/g)!.join('\n')
  assert.doesNotMatch(roots, /#30d158|#ffd60a|#ffb454|#0a84ff/i)
})

test('colour never fills a surface: --rec and --danger are never a background', () => {
  const fills = ['background', 'background-color'].flatMap((p) => findDeclarations(css, p))
  const coloured = fills.filter((d) => /var\(--(rec|danger)\)/.test(d.value))
  // единственное исключение §8 — бейдж ON AIR
  assert.deepEqual(coloured.map((d) => d.selector), ['.overlay .onair.rec'])
})

test('a success or warning is never coloured', () => {
  for (const sel of ['.ok', '.warn', '.setup-row.ok .setup-mark']) {
    const rule = css.match(new RegExp(`${sel.replace(/\./g, '\\.')}\\s*\\{[^}]*\\}`))
    assert.ok(rule, `нет правила ${sel}`)
    assert.match(rule![0], /color:\s*var\(--ink-2\)/, sel)
  }
})

test('the irreversible-action confirmation is the red text; the buttons are ordinary', () => {
  const rule = css.match(/\.modal-text-danger\s*\{[^}]*\}/)
  assert.ok(rule, 'нет правила .modal-text-danger')
  assert.match(rule![0], /color:\s*var\(--danger\)/)
  const clear = css.match(/button\.mw-history-clear\s*\{[^}]*\}/)![0]
  assert.doesNotMatch(clear, /--danger|--rec/)
})
