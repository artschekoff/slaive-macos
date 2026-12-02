// Окно истории (Stylebook §6, «История»): список строк из утверждённых
// элементов. Узел не грузит .tsx, поэтому разметка проверяется по исходнику
// (без комментариев), а оформление — по styles.css.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findBlocks, findDeclarations } from './css-tokens.ts'
import { fillDecls, redFills } from './style-guards.ts'

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')
const src = readFileSync(new URL('./HistoryView.tsx', import.meta.url), 'utf8')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:])\/\/.*$/gm, '$1')

const blocks = findBlocks(css)
const decl = (selector: string, prop: string) =>
  findDeclarations(css, prop)
    .filter((d) => d.selector === selector)
    .map((d) => d.value)

test('строка истории: время, длительность, начало текста, открыть и удалить — и ни следа плиток', () => {
  for (const cls of ['history-row"', 'history-row-open', 'history-row-time', 'history-row-duration', 'history-row-text', 'history-row-delete']) {
    assert.ok(src.includes(cls) || src.includes(cls.replace('"', '${')), `в разметке нет ${cls}`)
  }
  assert.equal(/history-tile|history-grid(?!-nav)|shortcut-badge/.test(src), false)
  assert.equal(/history-tile|history-grid/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), false)
})

test('пустая история — слова вместо пустого окна; шапка с очисткой только когда есть записи', () => {
  assert.match(src, /count === 0 && \(\s*<p className="mw-history-empty">\s*Nothing here yet\./)
  assert.match(src, /count > 0 && \(\s*<div className="mw-history-head">/)
  assert.deepEqual(decl('.mw-history-empty', 'color'), ['var(--ink-2)'])
})

test('текст мельче 14px в строке — --ink-2, а не --ink-3; начало текста — --ink', () => {
  for (const sel of ['.history-row-time', '.history-row-duration']) {
    assert.deepEqual(decl(sel, 'color'), ['var(--ink-2)'], sel)
    assert.match(decl(sel, 'font-size')[0], /^1[01](?:\.5)?px$/, sel)
  }
  assert.deepEqual(decl('.history-row-text', 'color'), ['var(--ink)'])
  // крестик — знак, а не текст: ему --ink-3 разрешён; остальным частям строки нет
  const list = blocks.filter((b) => /history-row/.test(b.selector) && !/delete/.test(b.selector)).map((b) => b.body).join('\n')
  assert.equal(/--ink-3/.test(list), false)
})

test('длительность — цифры не прыгают', () => {
  assert.deepEqual(decl('.history-row-duration', 'font-variant-numeric'), ['tabular-nums'])
})

test('строка — разделитель --line, последняя без него; радиус из набора', () => {
  assert.deepEqual(decl('.history-row', 'border-bottom'), ['1px solid var(--line)'])
  assert.deepEqual(decl('.history-row:last-child', 'border-bottom-color'), ['transparent'])
  assert.deepEqual(decl('.history-row', 'border-radius'), ['var(--r-tile)'])
})

const SEL = '.main-window .history-row.is-selected'
const HOVER = '.main-window .history-list button.history-row-open:not(:disabled):hover'
const ACTIVE = '.main-window .history-list button.history-row-open:not(:disabled):active'
const OPEN_SELECTED = '.main-window .history-row.is-selected button.history-row-open:not(:disabled)'

test('выбранная строка — --accent-soft с кольцом --accent-soft-line, на всю строку', () => {
  assert.deepEqual(decl(SEL, 'background'), ['var(--accent-soft)'])
  assert.deepEqual(decl(SEL, 'box-shadow'), ['inset 0 0 0 1px var(--accent-soft-line)'])
  assert.deepEqual(decl(OPEN_SELECTED, 'background'), ['transparent'])
})

test('наведение и нажатие стоят в файле ДО выбранной: активная строка не гаснет под мышью', () => {
  const at = (sel: string) => blocks.findIndex((b) => b.selector === sel)
  const [hover, active, sel, open] = [HOVER, ACTIVE, SEL, OPEN_SELECTED].map(at)
  assert.ok(hover >= 0 && active >= 0 && sel >= 0 && open >= 0, 'нет одного из четырёх правил')
  assert.ok(hover < open && active < open, 'кнопка выбранной строки должна идти после наведения и нажатия')
  assert.deepEqual(decl(HOVER, 'background'), ['var(--ctl)'])
  assert.deepEqual(decl(ACTIVE, 'background'), ['var(--ctl-hover)'])
})

test('удаление: крестик краснеет подписью, заливка нейтральная; красной заливки нет нигде в истории', () => {
  const hover = '.main-window button.history-row-delete:hover, .main-window button.mw-recent-forget:hover'
  const sel = blocks.find((b) => b.selector.replace(/\s+/g, ' ') === hover)
  assert.ok(sel, 'нет правила наведения крестика')
  assert.match(sel!.body, /color:\s*var\(--rec-text\)/)
  assert.match(sel!.body, /background:\s*var\(--ctl-hover\)/)
  assert.deepEqual(redFills(css), [])
  const historyFills = fillDecls(css).filter((d) => /history|modal/.test(d.selector))
  assert.ok(historyFills.length > 0, 'ни одной заливки у истории и модалки: тест слеп')
})

test('очистка всей истории — через подтверждение; одна запись удаляется сразу (решение, не недосмотр)', () => {
  assert.match(src, /onClick=\{\(\) => setConfirmingClear\(true\)\}/)
  assert.match(src, /onClick=\{onClearConfirmed\}/)
  assert.match(src, /onClick=\{\(\) => onDelete\(entry\)\}/)
  assert.match(src, /if \(!confirmingClear\) return/)
})
