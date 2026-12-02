import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { findDeclarations } from './css-tokens.ts'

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

// «Холодная кромка» красит состояния: --ok-text, --warn-text, --rec-text. Это
// не отменяет прежнего правила, а сдвигает его: цвет теперь законен, но не
// единственный носитель смысла. Состояние обязано нести знак И слово — иначе
// оно пропадёт для дальтоника и в монохромном режиме. Проверяется не отсутствие
// цвета, а то, что рядом с ним есть знак и слово.
const css = read('styles.css')
const STATE_COLOUR: Record<string, RegExp> = {
  '.ok': /^var\(--(?:ink-2|ok-text)\)$/,
  '.warn': /^var\(--(?:ink-2|warn-text)\)$/,
  '.err': /^var\(--(?:danger|rec-text)\)$/,
  // знак строки Setup: правило обязано быть (окно первого запуска), цвет — только роль «ok»
  '.setup-row.ok .setup-mark': /^var\(--(?:ink-2|ok-text)\)$/,
}

test('a state carries a sign AND a word: colour is allowed, colour alone is not', () => {
  for (const name of ['Ok', 'Warn', 'Err'] as const) {
    // знак — не буква и не цифра: он должен читаться без цвета
    assert.match(glyphOf(name), /^[^\p{L}\p{N}\s]$/u, `${name}: знак — не символ`)
    // слово — children в том же span: glyphOf уже требует «знак {children}»
  }
})

test('state colours come only from the role tokens, and a state is never hidden', () => {
  for (const [sel, allowed] of Object.entries(STATE_COLOUR)) {
    const colour = findDeclarations(css, 'color').filter((d) => d.selector === sel)
    assert.equal(colour.length, 1, `нет правила ${sel} с color`)
    assert.match(colour[0].value, allowed, sel)
    const hides = ['display', 'visibility', 'font-size', 'opacity', 'content']
      .flatMap((p) => findDeclarations(css, p))
      .filter((d) => d.selector === sel)
      .filter((d) => /^(?:none|hidden|0|0px|0\.?0*)$/.test(d.value))
    assert.deepEqual(hides, [], `${sel} прячет состояние`)
  }
})

// className пишут в двух формах: "строкой" и {выражением}. Вторая — ровно та,
// которой этот запрет и обходили: `hint dictionary-budget${over ? ' err' : ''}`
// в Settings.tsx. Регулярка по className="…" такую запись не видит вообще, и
// доказательство слепоты было прямо в дереве: SetupWindow.tsx печатает ' ok'
// через выражение, а тест проходил мимо. Поэтому из выражения вынимаются все
// строковые литералы плюс статический текст шаблонной строки — остальное
// (переменные, тернарники) к именам классов не относится.
// ponytail: одна ступень вложенности ${…} и никаких вычисляемых имён
// классов — так в этом дереве и написано; усложнять, если появится шаблон
// внутри шаблона или имя класса, собранное из переменных.
const STATE_CLASSES = ['ok', 'warn', 'err']

// Записанное решение, а не промах регулярки: строка Setup получает ' ok'
// именно так, и правило под него скоупнуто строкой (.setup-row.ok в
// styles.css) — общего .ok оно не создаёт, знак там свой (✓), а цвет
// нейтральный --ink-2. Разрешена пара «базовый класс .состояние», а не
// класс сам по себе: ' err' на той же строке тест всё равно поймает.
const ALLOWED_STATE_CLASSES = new Set(['setup-row.ok'])

const templateStatic = (s: string) => s.replace(/\$\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g, ' ')

function classNameLiterals(src: string): { base: string; names: string[] }[] {
  const out: { base: string; names: string[] }[] = []
  for (const m of src.matchAll(/className=(?:"([^"]*)"|\{((?:[^{}]|\{[^{}]*\})*)\})/g)) {
    const [, plain, expr] = m
    const chunks =
      plain !== undefined
        ? [plain]
        : [
            ...[...expr.matchAll(/`([^`]*)`/g)].map((q) => templateStatic(q[1])),
            ...[...expr.matchAll(/'([^']*)'|"([^"]*)"/g)].map((q) => q[1] ?? q[2]),
          ]
    const names = chunks.join(' ').split(/\s+/).filter(Boolean)
    if (names.length > 0) out.push({ base: names[0], names })
  }
  return out
}

test('classNameLiterals sees through className={…}: that is how the ban was slipped once', () => {
  const found = classNameLiterals("<p className={`hint budget${over ? ' err' : ''}`} />")
  assert.deepEqual(found, [{ base: 'hint', names: ['hint', 'budget', 'err'] }])
})

test('no window writes a bare .ok/.warn/.err class — only the components do', () => {
  const files = readdirSync(new URL('.', import.meta.url)).filter(
    (f) => f.endsWith('.tsx') && f !== 'StateText.tsx',
  )
  for (const f of files) {
    const bad = classNameLiterals(strip(read(f))).flatMap(({ base, names }) =>
      names
        .filter((c) => STATE_CLASSES.includes(c))
        .filter((c) => !ALLOWED_STATE_CLASSES.has(`${base}.${c}`))
        .map((c) => `${base}.${c}`),
    )
    assert.deepEqual(bad, [], f)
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

test('the clear-history modal: danger text, danger confirm label, and no solid button', () => {
  const src = strip(read('HistoryView.tsx'))
  const modal = src.slice(src.indexOf('className="modal-backdrop"'))
  assert.match(modal, /className="modal-text modal-text-danger"/)
  // Подпись подтверждающей кнопки — тоже красная: иначе «Cancel» и «Delete
  // everything» в этом диалоге не отличаются ничем, кроме прочитанного слова.
  assert.match(modal, /className="modal-confirm-danger"/)
  const classes = [...modal.matchAll(/className="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/))
  assert.ok(!classes.includes('primary'), 'в модалке есть сплошная кнопка .primary')
})
