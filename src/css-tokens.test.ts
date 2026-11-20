import test from 'node:test'
import assert from 'node:assert/strict'
import { findColorLiterals, findDeclarations } from './css-tokens.ts'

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

test('ignore skips by selector substring', () => {
  const css = `.keep { color: #111 } .drop-me { color: #222 }`
  assert.deepEqual(findColorLiterals(css, { ignore: ['.drop-me'] }).map((d) => d.value), ['#111'])
})

test('findDeclarations finds a property by name', () => {
  const css = `.a { backdrop-filter: blur(40px) } .b { color: #fff }`
  assert.deepEqual(findDeclarations(css, 'backdrop-filter'), [
    { selector: '.a', prop: 'backdrop-filter', value: 'blur(40px)' },
  ])
})
