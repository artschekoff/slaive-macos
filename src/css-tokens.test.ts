import test from 'node:test'
import assert from 'node:assert/strict'
import { findAllDeclarations, findBlocks, findColorLiterals, findDeclarations } from './css-tokens.ts'

test('a literal colour is found, a var is not', () => {
  const css = `.a { color: #fff; background: var(--bg); }`
  assert.deepEqual(findColorLiterals(css), [
    { selector: '.a', prop: 'color', value: '#fff' },
  ])
})

test('rgba, hsl and named colours count as literals', () => {
  const css = `.a { background: rgba(0,0,0,.5) } .b { border: 1px solid red } .c { color: hsl(0 0% 0%) }`
  assert.deepEqual(findColorLiterals(css).map((d) => d.selector), ['.a', '.b', '.c'])
})

test('non-colour properties are ignored', () => {
  const css = `.a { padding: 8px; border-radius: 999px; transition: background 120ms }`
  assert.deepEqual(findColorLiterals(css), [])
})

test('a shadow built only from variables is not a literal', () => {
  const css = `.a { box-shadow: var(--shadow-card) }`
  assert.deepEqual(findColorLiterals(css), [])
})

test('ignore skips by whole selector', () => {
  const css = `.keep { color: #111 } .drop-me { color: #222 }`
  assert.deepEqual(findColorLiterals(css, { ignore: ['.drop-me'] }).map((d) => d.value), ['#111'])
})

test('findDeclarations finds a property by name', () => {
  const css = `.a { backdrop-filter: blur(40px) } .b { color: #fff }`
  assert.deepEqual(findDeclarations(css, 'backdrop-filter'), [
    { selector: '.a', prop: 'backdrop-filter', value: 'blur(40px)' },
  ])
})

test('a colour inside a comment is ignored', () => {
  const css = `/* color: #fff */ .a { /* background: red */ padding: 0 }`
  assert.deepEqual(findColorLiterals(css), [])
})

test('a declaration inside @media reports the inner selector', () => {
  const css = `@media (prefers-color-scheme: dark) { .a { color: #000 } }`
  assert.deepEqual(findColorLiterals(css), [{ selector: '.a', prop: 'color', value: '#000' }])
})

test('a @keyframes step is read', () => {
  const css = `@keyframes pulse { from { color: red } 50% { background: rgba(0,0,0,.5) } to { opacity: 1 } }`
  assert.deepEqual(findColorLiterals(css).map((d) => d.selector), ['from', '50%'])
})

test('a comma selector is kept whole', () => {
  const css = `.a,\n.b > i { color: #fff }`
  assert.deepEqual(findColorLiterals(css).map((d) => d.selector), ['.a, .b > i'])
})

test('!important and uppercase hex are still literals', () => {
  const css = `.a { color: #FFF !important }`
  assert.deepEqual(findColorLiterals(css), [{ selector: '.a', prop: 'color', value: '#FFF !important' }])
})

test('a literal in a var fallback is a literal, a var fallback is not', () => {
  const css = `.a { color: var(--x, red) } .b { color: var(--x, rgb(0 0 0)) } .c { color: var(--x, var(--y, #fff)) } .d { color: var(--x, var(--y)) } .e { color: var(--x) }`
  assert.deepEqual(findColorLiterals(css).map((d) => d.selector), ['.a', '.b', '.c'])
})

test('a literal on a custom property is found and :root can be ignored', () => {
  const css = `:root { --bg: #fff } .c { --g: #fff; --h: var(--bg) }`
  assert.deepEqual(findColorLiterals(css, { ignore: [':root'] }), [
    { selector: '.c', prop: '--g', value: '#fff' },
  ])
})

test('findBlocks: слово селектора в комментарии блоком не считается', () => {
  const css = '/* см. :root[data-theme="dark"] { ниже } */\n:root[data-theme="dark"] { --a: 1; }'
  const hits = findBlocks(css).filter((b) => b.selector === ':root[data-theme="dark"]')
  assert.equal(hits.length, 1)
  assert.equal(hits[0].body.trim(), '--a: 1;')
})

test('findBlocks: вложенный блок знает родителя, порядок — как в файле', () => {
  const css = '@media (x) { :root:not([a]) { --a: 1; } }\n.b { --c: 2; }'
  const bs = findBlocks(css)
  assert.deepEqual(bs.map((b) => b.selector), ['@media (x)', ':root:not([a])', '.b'])
  assert.deepEqual(bs[1].parents, ['@media (x)'])
})

test('findAllDeclarations отдаёт объявления без комментариев', () => {
  const css = '.a { /* color: red; */ margin: 0 }'
  assert.deepEqual(findAllDeclarations(css), [{ selector: '.a', prop: 'margin', value: '0' }])
})

test('ignore не пропускает потомка исключённого селектора', () => {
  const css = ':root[data-theme="dark"] { --a: #111 } :root[data-theme="dark"] .hint { color: #fff }'
  const found = findColorLiterals(css, { ignore: [':root[data-theme="dark"]'] })
  assert.deepEqual(found.map((d) => d.selector), [':root[data-theme="dark"] .hint'])
})

test('ignore понимает список селекторов через запятую', () => {
  const css = ':root[data-theme="light"],\n:root:not([data-theme]) { --a: #111 }'
  assert.deepEqual(findColorLiterals(css, { ignore: [':root[data-theme="light"]', ':root:not([data-theme])'] }), [])
})
