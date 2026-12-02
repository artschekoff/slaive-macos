import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findColorLiterals, findDeclarations } from './css-tokens.ts'

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')

// Имена, которыми пользуются все правила ниже (задачи 5–9 переведут их на
// эти токены). Список — контракт слоя токенов, а не описание файла: убрать
// имя отсюда значит сломать роль.
const TOKENS = [
  '--page', '--surface', '--surface-2', '--rim', '--rim-hot', '--gloss',
  '--gloss-edge', '--drop', '--ink', '--ink-2', '--ink-3', '--line', '--ctl',
  '--ctl-line', '--ctl-hover', '--accent', '--accent-2', '--accent-ink',
  '--accent-soft', '--accent-soft-line', '--accent-text', '--rec', '--rec-soft',
  '--rec-line', '--rec-text', '--ok-text', '--warn-text', '--pop', '--pop-line',
  '--pop-drop',
]

const LIGHT = ':root[data-theme="light"]'
const DARK = ':root[data-theme="dark"]'
const MEDIA = '@media (prefers-color-scheme: dark)'

// Тело блока по началу его селектора, со вложенными скобками (media держит
// :root внутри себя), поэтому регулярка [^}]* здесь не годится.
function block(sel: string): string {
  const at = css.indexOf(sel)
  assert.ok(at >= 0, `нет блока ${sel}`)
  const open = css.indexOf('{', at)
  let depth = 0
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++
    else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i)
  }
  throw new Error(`блок ${sel} не закрыт`)
}

const tokenNames = (blk: string) =>
  [...new Set([...blk.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]))].sort()

test('все три блока объявляют один и тот же набор имён', () => {
  const dark = tokenNames(block(DARK))
  assert.deepEqual(tokenNames(block(LIGHT)), dark)
  assert.deepEqual(tokenNames(block(MEDIA)), dark)
})

test('набор имён покрывает контракт слоя токенов', () => {
  const dark = tokenNames(block(DARK))
  assert.deepEqual(TOKENS.filter((t) => !dark.includes(t)), [])
})

test('движок рисует своё по теме: color-scheme объявлена в каждом из трёх блоков', () => {
  assert.match(block(LIGHT), /color-scheme:\s*light/)
  assert.match(block(DARK), /color-scheme:\s*dark/)
  assert.match(block(MEDIA), /color-scheme:\s*dark/)
})

test('системная тема следует за ОС, когда пользователь не выбрал вручную', () => {
  assert.match(css, /@media \(prefers-color-scheme: dark\)[\s\S]*?:root:not\(\[data-theme="light"\]\)/)
})

// «Системная» снимает атрибут (theme.ts). Без этого светлая ОС оставалась бы
// без единого токена: блок [data-theme="light"] к ней не применим.
// У :root:not([data-theme]) и :root:not([data-theme="light"]) специфичность
// одинакова, победителя решает порядок в файле: светлый, @media, ручной тёмный.
// Переставленный светлый блок оставил бы тёмную ОС без атрибута светлой, а
// набор имён и значения при этом остались бы зелёными.
test('порядок блоков: светлый, затем @media, затем ручной тёмный', () => {
  const light = css.indexOf(':root:not([data-theme]) {')
  const media = css.indexOf(MEDIA)
  const dark = css.indexOf(DARK + ' {')
  assert.ok(light >= 0 && media >= 0 && dark >= 0, 'не найден один из блоков')
  assert.ok(light < media, 'светлый блок обязан стоять до @media')
  assert.ok(media < dark, '@media обязан стоять до ручного тёмного')
})

// Синонимы старого моста указывают на градиенты (--surface, --drop), а color
// градиента не принимает: объявление молча уходит в unset.
test('в свойства, не принимающие градиент, не попадает токен-градиент', () => {
  const gradients = ['--surface', '--bg', '--bg-raised', '--pop', '--page-wash', '--rim', '--rim-hot', '--gloss']
  const colourOnly = ['color', 'border-color', 'outline-color', 'caret-color', 'fill', 'stroke',
    'text-decoration-color', '-webkit-text-fill-color']
  const bad = colourOnly
    .flatMap((p) => findDeclarations(css, p))
    .filter((d) => gradients.some((g) => new RegExp(`var\\(${g}\\)`).test(d.value)))
  assert.deepEqual(bad, [])
})

test('без атрибута data-theme светлая ОС получает светлые токены', () => {
  assert.match(css, /:root:not\(\[data-theme\]\)\s*\{/)
})

// §9 называет этот инвариант дважды, а проверки у него не было: тест выше
// требует, чтобы токен в тёмном блоке ПРИСУТСТВОВАЛ, но не чтобы значения
// совпадали. Односторонняя правка — самая вероятная ошибка в этом файле, и
// самая трудная для опознания: «тёмная» руками при светлой системе
// выглядит чуть иначе, чем тёмная система, а оба блока по отдельности
// выглядят правильными. Сравниваются и значения, и набор свойств целиком,
// поэтому color-scheme: dark тоже обязан стоять в обоих.
// ponytail: порядок объявлений не сравнивается (списки сортируются) —
// инвариант §9 про значения, а не про строки; усложнять, если блоки начнут
// расходиться порядком настолько, что их станет трудно читать рядом.
function themeDecls(blk: string): string[] {
  // тело media-блока — это вложенное правило, берём то, что внутри него
  const body = blk.includes('{') ? blk.slice(blk.lastIndexOf('{') + 1) : blk
  return [...body.matchAll(/([-\w]+)\s*:\s*([^;]+);/g)]
    .map((m) => `${m[1]}: ${m[2].replace(/\s+/g, ' ').trim()}`)
    .sort()
}

test('both dark blocks declare the same values, not merely the same token names', () => {
  const media = themeDecls(block(MEDIA))
  const manual = themeDecls(block(DARK))
  assert.ok(media.length >= TOKENS.length, `разбор тёмного блока сломан: ${media.length}`)
  assert.deepEqual(media, manual)
})

// Список исключений здесь пуст и пополняться не должен: единственное, что
// вызывающий пропускает, — блоки токенов (':root'), где цвета объявляются
// литералами по замыслу. Литерал в компоненте — не «пока не дошли», а ошибка:
// тема тихо разъедется. Нужен новый цвет — заводите токен в §2 гайда.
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

// Тест «цветных токенов ровно два» и тест «нет зелёного и жёлтого» убраны:
// «Холодная кромка» вводит синий акцент и полутона для ok/warn/rec как роли
// (--accent*, --ok-text, --warn-text), и палитра из серого плюс красного больше
// не инвариант. Что цвет не заливает поверхности вне ON AIR — проверяет тест
// ниже, пока правила не переписаны (задачи 5–9).

// Правила используют токены, объявленные хоть в одном блоке: синонимы старых
// имён лежат в :root, темы — в трёх блоках.
test('every token the rules use is declared somewhere in the token layer', () => {
  const layer = [block(':root {'), block(LIGHT), block(DARK)].join('\n')
  const declared = new Set([...layer.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
  const used = new Set([...css.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]))
  assert.deepEqual([...used].filter((v) => !declared.has(v)), [])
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

// §8: красным становится подтверждение в модальном окне — текст и подпись
// кнопки, которую нажимают. Заливка кнопки при этом серая: §10 не красит
// кнопку. Кнопка «Clear» в самой истории (.mw-history-clear) остаётся
// нейтральной целиком — там отказаться уже негде, модалка впереди.
test('the irreversible-action confirmation is red in text only; the fill stays grey', () => {
  for (const sel of ['.modal-text-danger', '.modal-actions button.modal-confirm-danger']) {
    const rule = css.match(new RegExp(`${sel.replace(/[.[\]]/g, '\\$&')}\\s*\\{[^}]*\\}`))
    assert.ok(rule, `нет правила ${sel}`)
    assert.match(rule![0], /color:\s*var\(--danger\)/, sel)
    assert.doesNotMatch(rule![0], /background/, sel)
  }
  const clear = css.match(/button\.mw-history-clear\s*\{[^}]*\}/)![0]
  assert.doesNotMatch(clear, /--danger|--rec/)
})

// §1: полупрозрачных заливок поверх фона нет, кроме подложки модального слоя.
// opacity на элементе с background делает заливку полупрозрачной — гаснуть надо
// цветом текста. Подложка исключения не требует: она полупрозрачна цветом
// токена --scrim (альфа внутри rgba), а не свойством opacity.
//
// Состояние объявляют отдельным правилом (.lang-force:disabled, .mic.busy), а
// заливку — базовым, поэтому сравнивать «в одном ли правиле» нельзя: дефект
// пролезет именно так. Селектор состояния сводится к базовому — без
// псевдокласса и без последнего составного класса.
// ponytail: сведение строковое и снимает только хвост (:псевдо, .класс без
// пробела перед ним); состояние, записанное иначе ([disabled], :is(…)), не
// поймается, усложнять, когда такое правило появится.
// Сведение даёт три кандидата: сам селектор, селектор без псевдокласса и
// селектор без последнего составного класса (.mic.busy -> .mic). Третий не
// «лишний»: без него .mic.busy не находит базовое .mic.
const bgSelectors = new Set(
  ['background', 'background-color']
    .flatMap((p) => findDeclarations(css, p))
    .flatMap((d) => d.selector.split(',').map((s) => s.trim())),
)
function reduce(sel: string): string[] {
  const noPseudo = sel.replace(/(?::{1,2}[\w-]+(?:\([^)]*\))?)+$/, '')
  return [sel, noPseudo, noPseudo.replace(/(?<=[\w\]])\.[\w-]+$/, '')]
}
const hasBackground = (selector: string) =>
  selector.split(',').some((s) => reduce(s.trim()).some((c) => bgSelectors.has(c)))

test('no element with a background also sets opacity, in the same rule or a state rule', () => {
  // шаги @keyframes (50%, from, to) — не правила элемента, их проверяет тест ниже
  const isStep = (s: string) => /^(?:\d+%|from|to)$/.test(s)
  const both = findDeclarations(css, 'opacity')
    .filter((d) => !isStep(d.selector))
    .filter((d) => hasBackground(d.selector))
    .map((d) => d.selector)
  assert.deepEqual(both, [])
})

// Анимация opacity на элементе с заливкой — та же полупрозрачная заливка, только
// на часть цикла. Полноэкранные появления/уходы (mw-slide-*, mw-rise-in) ходят
// по панелям, а не по залитым контролам, и под проверку не попадают: она смотрит,
// кто именно использует @keyframes с opacity.
test('no @keyframes that animates opacity is used by an element with a background', () => {
  const animated = [...css.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]|\{[^{}]*\})*)\}/g)]
    .filter((m) => /\bopacity\s*:/.test(m[2]))
    .map((m) => m[1])
  assert.ok(animated.length > 0, 'ни одной opacity-анимации: тест слеп или разбор сломан')
  const users = ['animation', 'animation-name']
    .flatMap((p) => findDeclarations(css, p))
    .filter((d) => animated.some((n) => new RegExp(`(?<![\\w-])${n}(?![\\w-])`).test(d.value)))
    .filter((d) => hasBackground(d.selector))
    .map((d) => d.selector)
  assert.deepEqual(users, [])
})
