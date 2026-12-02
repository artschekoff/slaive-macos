// Сторож, который ни разу не сработал, ничего не доказывает: в этой ветке уже
// шесть раз находились такие. Здесь каждый сторож стилей получает нарушение,
// подложенное в настоящий styles.css, и обязан его назвать; на чистом файле он
// обязан молчать. Нарушение дописывается в конец текста (или правится строка),
// сам файл на диске не трогается.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  accent2Strays,
  aliasesOf,
  localPropStrays,
  primaryColouredFills,
  primaryGlassProblems,
  redFills,
  selectorOwns,
} from './style-guards.ts'
import { overlayHeight, trackWidth } from './panel-metrics.ts'
import { escapeAction } from './overlay-escape.ts'

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')
const withRule = (rule: string) => `${css}\n${rule}\n`
const swap = (from: string, to: string) => {
  assert.ok(css.includes(from), `в styles.css нет «${from}»: мутация устарела`)
  return css.replace(from, to)
}

test('чистый styles.css: все сторожа молчат', () => {
  assert.deepEqual(localPropStrays(css), [])
  assert.deepEqual(redFills(css), [])
  assert.deepEqual(accent2Strays(css), [])
  assert.deepEqual(primaryColouredFills(css), [])
  assert.deepEqual(primaryGlassProblems(css), [])
})

// ---- 1. граница селектора у локальных свойств ----
test('selectorOwns: хозяин — сам, потомок, состояние, псевдоэлемент; не соседний класс', () => {
  assert.ok(selectorOwns('.slider', '.slider'))
  assert.ok(selectorOwns('.slider', '.slider .thumb'))
  assert.ok(selectorOwns('.slider', '.slider:hover'))
  assert.ok(selectorOwns('.slider', '.slider::-webkit-slider-thumb'))
  assert.ok(!selectorOwns('.slider', '.slider-row'))
  assert.ok(!selectorOwns('.slider', '.sliderx'))
})

test('локальное --p, использованное в .slider-row, — нарушение (префикс без границы не хозяин)', () => {
  const bad = localPropStrays(withRule('.slider-row { padding: var(--p) }'))
  assert.deepEqual(bad, ['.slider-row → --p'])
})

test('локальное --rimw в соседнем классе .chassisx — нарушение, а в .chassis::before — нет', () => {
  assert.deepEqual(localPropStrays(withRule('.chassisx { margin: var(--rimw) }')), ['.chassisx → --rimw'])
  assert.deepEqual(localPropStrays(withRule('.chassis:hover { margin: var(--rimw) }')), [])
})

// ---- 2. красный в фоне напрямую и через алиас ----
test('background: var(--rec-text) — нарушение (раньше алиасов искали только от --rec и --danger)', () => {
  assert.deepEqual(redFills(withRule('.bad { background: var(--rec-text) }')), ['.bad'])
})

test('красный фон через алиас --rec-text и через алиас алиаса — нарушение', () => {
  assert.deepEqual(redFills(withRule('.a { --tone: var(--rec-text) } .a b { background: var(--tone) }')), ['.a b'])
  assert.deepEqual(
    redFills(withRule('.a { --tone: var(--rec) } .a { --tone2: var(--tone) } .a i { background-color: var(--tone2) }')),
    ['.a i'],
  )
})

test('--rec-soft и --rec-line — не красный фон: кольцо микрофона законно', () => {
  assert.deepEqual(redFills(withRule('.ring { background: var(--rec-soft); border-color: var(--rec-line) }')), [])
})

// ---- 3. регистр имени алиаса ----
test('алиас с заглавной буквой в имени опознаётся: --Tint → --accent-2 → фон', () => {
  const bad = accent2Strays(withRule('.card { --Tint: var(--accent-2) } .card b { background: var(--Tint) }'))
  assert.deepEqual(bad, ['.card b'])
  assert.ok(aliasesOf(withRule('.c { --Tint: var(--accent-2) }'), '--accent-2').includes('--tint'))
})

test('ссылка var(--Accent-2) с заглавной буквой тоже ловится', () => {
  assert.deepEqual(accent2Strays(withRule('.x { background: var(--Accent-2) }')), ['.x'])
})

// ---- 4. outline и border с --accent-2 ----
test('outline, border и border-color с --accent-2 — нарушение; у переключателя «включено» — нет', () => {
  assert.deepEqual(accent2Strays(withRule('.x { outline: 2px solid var(--accent-2) }')), ['.x'])
  assert.deepEqual(accent2Strays(withRule('.x { border: 1px solid var(--accent-2) }')), ['.x'])
  assert.deepEqual(accent2Strays(withRule('.x { border-left-color: var(--accent-2) }')), ['.x'])
  assert.deepEqual(accent2Strays(withRule('.x { box-shadow: inset 0 0 0 9px var(--accent-2) }')), ['.x'])
  assert.deepEqual(accent2Strays(withRule('.sw.on { border: 1px solid var(--accent-2) }')), [])
})

// ---- 5. высота окна и ширина дорожки читают styles.css ----
test('правка padding в стилях двигает расчётную высоту окна', () => {
  const base = overlayHeight(css)
  assert.ok(overlayHeight(swap('padding: var(--gap-2) var(--gap-3);\n}\n\n.overlay-spring', 'padding: var(--gap-3) var(--gap-3);\n}\n\n.overlay-spring')) > base)
  assert.ok(overlayHeight(swap('padding: var(--gap-1) var(--gap-4) var(--gap-4);\n}\n\n/* .cm-editor', 'padding: var(--gap-1) var(--gap-4) var(--gap-2);\n}\n\n/* .cm-editor')) < base)
  assert.ok(overlayHeight(swap('height: 74px;\n  min-height: 0;', 'height: 80px;\n  min-height: 0;')) > base)
})

test('ширина времени и поля дорожки двигают расчётную ширину дорожки', () => {
  const base = trackWidth(css, 440)
  assert.ok(trackWidth(swap('width: 11ch;', 'width: 9ch;'), 440) > base)
  assert.ok(trackWidth(swap('padding: 0 var(--gap-4) var(--gap-3);', 'padding: 0 var(--gap-5) var(--gap-3);'), 440) < base)
  assert.ok(trackWidth(swap('--rimw: 1.5px', '--rimw: 3px'), 440) < base)
})

// ---- 6. порядок Escape — поведение ----
test('перенос ветки меню ниже «редактор в фокусе» ловится поведением', () => {
  // эталонная перестановка: та, что ломала бы панель
  const broken = (s: Parameters<typeof escapeAction>[0]) =>
    s.accessModal ? 'close-access-modal' : s.permissionPane ? 'close-permission-pane' : s.editorFocused ? 'leave-to-editor' : s.menuOpen ? 'close-menu' : 'hide-panel'
  const s = { accessModal: false, permissionPane: false, menuOpen: true, editorFocused: true }
  assert.equal(escapeAction(s), 'close-menu')
  assert.notEqual(broken(s), escapeAction(s))
})

// ---- 2.4. главная кнопка: положительная проверка ----
test('фон главной кнопки --accent-soft или --ctl: проходит отрицательный сторож, но не положительный', () => {
  const soft = swap('.btn.primary {\n  background: linear-gradient(var(--ctl-hover), var(--ctl-hover));', '.btn.primary {\n  background: var(--accent-soft);')
  assert.deepEqual(primaryColouredFills(soft), [], 'мутация должна обходить отрицательный сторож')
  assert.equal(primaryGlassProblems(soft).length, 1)
  const solid = swap('.btn.primary {\n  background: linear-gradient(var(--ctl-hover), var(--ctl-hover));', '.btn.primary {\n  background: var(--ctl-hover);')
  assert.equal(primaryGlassProblems(solid).length, 1, 'сплошной покой не интерполируется с градиентом наведения')
  const plain = swap('.btn.primary {\n  background: linear-gradient(var(--ctl-hover), var(--ctl-hover));', '.btn.primary {\n  background: var(--ctl);')
  assert.equal(primaryGlassProblems(plain).length, 1)
})

test('светлая главная кнопка без --pop (оба исполнения) — нарушение', () => {
  const manual = swap(':root[data-theme="light"] :is(.chassis button.primary, .btn.primary) {\n  background: var(--pop);', ':root[data-theme="light"] :is(.chassis button.primary, .btn.primary) {\n  background: var(--ctl-hover);')
  assert.equal(primaryGlassProblems(manual).length, 1)
  const system = swap('  :root:not([data-theme]) :is(.chassis button.primary, .btn.primary) {\n    background: var(--pop);', '  :root:not([data-theme]) :is(.chassis button.primary, .btn.primary) {\n    background: var(--surface-2);')
  assert.equal(primaryGlassProblems(system).length, 1)
})

test('цветная заливка главной кнопки ловится и отрицательным сторожем', () => {
  assert.deepEqual(primaryColouredFills(withRule('.btn.primary { background: var(--accent) }')), ['.btn.primary'])
  assert.deepEqual(primaryColouredFills(withRule('.p { --c: var(--ok-text) } .p.primary { background: var(--c) }')), ['.p.primary'])
})
