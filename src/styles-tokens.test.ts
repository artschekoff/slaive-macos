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
  const body = blk.slice(blk.indexOf('{', blk.indexOf(':root')) + 1)
  return [...body.matchAll(/([-\w]+)\s*:\s*([^;]+);/g)]
    .map((m) => `${m[1]}: ${m[2].replace(/\s+/g, ' ').trim()}`)
    .sort()
}

test('both dark blocks declare the same values, not merely the same token names', () => {
  const media = themeDecls(block(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?\n\}/))
  const manual = themeDecls(block(/:root\[data-theme="dark"\]\s*\{[^}]*\}/))
  assert.ok(media.length >= TOKENS.length, `разбор тёмного блока сломан: ${media.length}`)
  assert.deepEqual(media, manual)
})

test('the engine-drawn furniture gets a theme too: color-scheme in every block', () => {
  assert.match(block(/:root\s*\{[^}]*\}/), /color-scheme:\s*light/)
  for (const re of [
    /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?\n\}/,
    /:root\[data-theme="dark"\]\s*\{[^}]*\}/,
  ]) {
    assert.match(block(re), /color-scheme:\s*dark/, String(re))
  }
})

test('the dark media block does not fight a manual light choice', () => {
  const media = block(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?\n\}/)
  assert.match(media, /:root:not\(\[data-theme="light"\]\)/)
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

// Цветным считается токен по значению, а не по имени: будущий --success или
// --brand с любым названием всё равно попадёт сюда. Серая шкала слегка
// подкрашена (--ink-2 — холодный серый), поэтому порог не нулевой.
// Запас измерен: самый «цветной» из серых токенов — 0.083 (--ink и --solid
// тёмной темы, #f2f2f4), а --rec и --danger сидят на 0.67–1.0. Порог 0.12 —
// между ними; приглушённый фирменный оттенок (#6b7a99 ≈ 0.18, #5a6f8f ≈ 0.23)
// уже его пробивает. Поднимать порог выше 0.15 нельзя: такие оттенки пройдут.
// ponytail: читаются только #rgb и #rrggbb; rgb()/hsl()/#rrggbbaa в блоках
// токенов не проверяются (сегодня их нет, кроме серых rgba для линий и теней),
// усложнять, когда в токен попадёт цвет не в hex.
const MAX_GREY_SATURATION = 0.12
function saturation(hex: string): number {
  const full = hex.length === 4 ? '#' + [...hex.slice(1)].map((c) => c + c).join('') : hex
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1))
}

test('saturation() expands #rgb: a 3-digit red is coloured, a 3-digit grey is not', () => {
  assert.ok(saturation('#f44') > MAX_GREY_SATURATION)
  assert.ok(saturation('#eee') <= MAX_GREY_SATURATION)
})

test('only two colour tokens exist, by value, in every theme block', () => {
  const blocks = css.match(/(?::root[^{]*|@media[^{]*\{\s*:root[^{]*)\{[^}]*\}/g)!
  const coloured = new Set<string>()
  for (const blk of blocks) {
    for (const m of blk.matchAll(/(--[a-z0-9-]+)\s*:\s*(#(?:[0-9a-f]{6}|[0-9a-f]{3}))(?![0-9a-f])/gi)) {
      if (saturation(m[2]) > MAX_GREY_SATURATION) coloured.add(m[1])
    }
  }
  assert.deepEqual([...coloured].sort(), ['--danger', '--rec'])
})

test('every token the rules use is declared in :root', () => {
  const light = block(/:root\s*\{[^}]*\}/)
  const declared = new Set([...light.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]))
  const used = new Set([...css.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1]))
  assert.deepEqual([...used].filter((v) => !declared.has(v)), [])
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
