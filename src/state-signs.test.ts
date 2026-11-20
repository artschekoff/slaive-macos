import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

// Node не грузит .tsx (ERR_UNKNOWN_FILE_EXTENSION), поэтому компоненты не
// рендерятся, а разбираются по исходнику — без комментариев и по телам функций,
// чтобы глиф из прозы выше не засчитался за глиф в разметке.
const read = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')
const strip = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')

const stateText = strip(read('StateText.tsx'))

function glyphOf(name: 'Ok' | 'Warn' | 'Err'): string {
  const body = stateText.match(new RegExp(`function ${name}\\([^)]*\\)\\s*\\{([\\s\\S]*?)\\n\\}`))
  assert.ok(body, `нет функции ${name}`)
  const m = body![1].match(/<span className="(\w+)">(\S+) \{children\}<\/span>/)
  assert.ok(m, `${name} не печатает знак перед children`)
  assert.equal(m![1], name.toLowerCase())
  return m![2]
}

test('the three states print three different signs, so none relies on colour', () => {
  const signs = [glyphOf('Ok'), glyphOf('Warn'), glyphOf('Err')]
  assert.equal(new Set(signs).size, 3, signs.join(' '))
})

test('no window writes a bare .ok/.warn/.err class — only the components do', () => {
  const files = readdirSync(new URL('.', import.meta.url)).filter(
    (f) => f.endsWith('.tsx') && f !== 'StateText.tsx',
  )
  for (const f of files) {
    const classes = [...strip(read(f)).matchAll(/className="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/))
    assert.deepEqual(classes.filter((c) => ['ok', 'warn', 'err'].includes(c)), [], f)
  }
})

test('message strips in the main window and history say their error with <Err>', () => {
  for (const f of ['MainWindow.tsx', 'HistoryView.tsx']) {
    assert.match(strip(read(f)), /className="mw-error">\s*<Err>/, f)
  }
})

test('Setup marks are ✓ / ✕ / — and the ✓ and ✕ are the components’ own signs', () => {
  const src = strip(read('SetupWindow.tsx'))
  const m = src.match(/c\.ok\s*\?\s*'(.)'\s*:\s*c\.required\s*\?\s*'(.)'\s*:\s*'(.)'/)
  assert.ok(m, 'нет тернарника знака строки')
  const [, ok, fail, optional] = m!
  assert.equal(new Set([ok, fail, optional]).size, 3)
  assert.equal(ok, glyphOf('Ok'))
  assert.equal(fail, glyphOf('Err'))
  assert.match(src, /className="setup-mark"\s+role="img"\s+aria-label=/)
})

test('the clear-history modal: danger text, and no solid button at all', () => {
  const src = strip(read('HistoryView.tsx'))
  const modal = src.slice(src.indexOf('className="modal-backdrop"'))
  assert.match(modal, /className="modal-text modal-text-danger"/)
  const classes = [...modal.matchAll(/className="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/))
  assert.ok(!classes.includes('primary'), 'в модалке есть сплошная кнопка .primary')
})
