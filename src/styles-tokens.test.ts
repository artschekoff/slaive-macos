import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  findAllDeclarations,
  findBlocks,
  findColorLiterals,
  findDeclarations,
  type Block,
} from './css-tokens.ts'
import {
  accent2Strays,
  aliasesOf,
  fillDecls,
  localProps,
  localPropStrays,
  paintDecls,
  primaryColouredFills,
  primaryGlassProblems,
  redFills,
  tokenLayerNames,
  usesAny,
  varNames,
} from './style-guards.ts'

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')
const mockupHtml = readFileSync(new URL('../docs/design/glass-mockup.html', import.meta.url), 'utf8')

// Имена, которыми пользуются все правила ниже (задачи 5–9 переведут их на
// эти токены). Список — контракт слоя токенов, а не описание файла: убрать
// имя отсюда значит сломать роль.
const TOKENS = [
  '--page', '--surface', '--surface-2', '--rim', '--rim-hot', '--gloss',
  '--gloss-edge', '--drop', '--ink', '--ink-2', '--ink-3', '--line', '--ctl',
  '--ctl-line', '--ctl-hover', '--accent', '--accent-2', '--accent-ink',
  '--accent-soft', '--accent-soft-line', '--accent-text', '--rec', '--rec-soft',
  '--rec-line', '--rec-text', '--ok-text', '--warn-text', '--pop', '--pop-line',
  '--pop-drop', '--scrim',
]

// Токены, которые от темы не зависят и живут в обычном :root: шрифт, радиусы,
// отступы, кривая и длительности. Их исчезновение тема-тестами не видно, а
// правила ниже без них молча теряют шрифт или скругление.
const ROOT_TOKENS = [
  '--font-ui', '--r-window', '--r-card', '--r-field', '--r-tile', '--r-pill',
  '--gap-1', '--gap-2', '--gap-3', '--gap-4', '--gap-5', '--gap-6',
  '--ease', '--fast', '--base',
]

const LIGHT = ':root[data-theme="light"]'
const DARK = ':root[data-theme="dark"]'
const MEDIA = '@media (prefers-color-scheme: dark)'
const MEDIA_DARK = ':root:not([data-theme="light"])'

// Блок токенов — это ровно эти селекторы целиком. `:root[…] .что-то` — уже
// правило компонента, и литерал в нём ошибка.
const TOKEN_BLOCK_SELECTORS = [':root', LIGHT, ':root:not([data-theme])', DARK, MEDIA_DARK]

const BLOCKS = findBlocks(css)

// Блок по точному селектору (один из списка через запятую), а не по подстроке
// сырого текста: упоминание селектора в комментарии раньше правила уводило
// старый разбор в чужое место. Дубль блока — тоже ошибка: победил бы последний.
function pick(sel: string, parent?: string): Block {
  const hits = BLOCKS.filter(
    (b) =>
      b.selector.split(',').map((x) => x.trim()).includes(sel) &&
      (parent === undefined || b.parents.at(-1) === parent),
  )
  assert.equal(hits.length, 1, `блок ${sel}${parent ? ` в ${parent}` : ''} найден ${hits.length} раз`)
  return hits[0]
}
const block = (sel: string, parent?: string) => pick(sel, parent).body
// Тёмные значения внутри media лежат во вложенном правиле.
const mediaDark = () => block(MEDIA_DARK, MEDIA)

const tokenNames = (blk: string) =>
  [...new Set([...blk.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]))].sort()

test('все три блока объявляют один и тот же набор имён', () => {
  const dark = tokenNames(block(DARK))
  assert.deepEqual(tokenNames(block(LIGHT)), dark)
  assert.deepEqual(tokenNames(mediaDark()), dark)
})

test('набор имён покрывает контракт слоя токенов', () => {
  const dark = tokenNames(block(DARK))
  assert.deepEqual(TOKENS.filter((t) => !dark.includes(t)), [])
})

test('независимые от темы токены (шрифт, радиусы, отступы, кривая) на месте в :root', () => {
  assert.deepEqual(ROOT_TOKENS.filter((t) => !tokenNames(block(':root')).includes(t)), [])
})

test('движок рисует своё по теме: color-scheme объявлена в каждом из трёх блоков', () => {
  assert.match(block(LIGHT), /color-scheme:\s*light/)
  assert.match(block(DARK), /color-scheme:\s*dark/)
  assert.match(mediaDark(), /color-scheme:\s*dark/)
})

test('системная тема следует за ОС, когда пользователь не выбрал вручную', () => {
  assert.equal(pick(MEDIA_DARK, MEDIA).parents.at(-1), MEDIA)
})

// «Системная» снимает атрибут (theme.ts). Без этого светлая ОС оставалась бы
// без единого токена: блок [data-theme="light"] к ней не применим.
// У :root:not([data-theme]) и :root:not([data-theme="light"]) специфичность
// одинакова, победителя решает порядок в файле: светлый, @media, ручной тёмный.
// Переставленный светлый блок оставил бы тёмную ОС без атрибута светлой, а
// набор имён и значения при этом остались бы зелёными. Позиции берутся у
// разобранных блоков, а не indexOf по тексту: слово из комментария не обманет.
test('порядок блоков: светлый, затем @media, затем ручной тёмный', () => {
  const light = pick(':root:not([data-theme])').start
  const media = pick(MEDIA).start
  const dark = pick(DARK).start
  assert.ok(light < media, 'светлый блок обязан стоять до @media')
  assert.ok(media < dark, '@media обязан стоять до ручного тёмного')
})

test('без атрибута data-theme светлая ОС получает светлые токены', () => {
  assert.ok(pick(LIGHT) === pick(':root:not([data-theme])'), 'светлый и «без атрибута» — один блок')
})

// Градиент в свойстве, принимающем только цвет (color, border-*-color,
// outline-color, fill, stop-color, accent-color …; сокращённые border/outline
// тоже, ими градиент не задать), объявление молча отбрасывает: элемент
// наследует чужое. Список градиентов выводится из блоков токенов, а не пишется
// руками: токен-градиент, заведённый позже, или его синоним (--x: var(--surface))
// попадёт под проверку сам. Свойства ищутся по шаблону
// (-color$ и сокращения), а не по перечню: любая сторона и логические
// border-block-start-color и т. п. входят без правки теста.
function gradientTokens(): Set<string> {
  const layer = [block(':root'), block(LIGHT), block(DARK), mediaDark()].join('\n')
  const defs = new Map<string, string>()
  for (const m of layer.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/g)) defs.set(m[1], m[2])
  const grads = new Set<string>()
  for (let grew = true; grew; ) {
    grew = false
    for (const [name, value] of defs) {
      if (grads.has(name)) continue
      const alias = [...value.matchAll(/var\((--[a-z0-9-]+)/g)].some((m) => grads.has(m[1]))
      if (/gradient\(/i.test(value) || alias) {
        grads.add(name)
        grew = true
      }
    }
  }
  return grads
}

const COLOUR_ONLY =
  /^(?:color|-?[a-z-]*-color|fill|stroke|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|outline|column-rule|box-shadow|text-shadow)$/

test('токены-градиенты выводятся из блоков токенов, и вывод не слеп', () => {
  const grads = gradientTokens()
  for (const t of ['--surface', '--rim', '--rim-hot', '--gloss', '--pop', '--page-wash']) {
    assert.ok(grads.has(t), `${t} не опознан как градиент`)
  }
  for (const t of ['--ink', '--accent', '--ctl', '--drop']) assert.ok(!grads.has(t), `${t} принят за градиент`)
})

test('в свойства, не принимающие градиент, не попадает токен-градиент', () => {
  const grads = [...gradientTokens()]
  const bad = findAllDeclarations(css)
    .filter((d) => COLOUR_ONLY.test(d.prop) && d.prop !== 'background-image')
    .filter((d) => grads.some((g) => new RegExp(`var\\(${g}\\b(?![\\w-])`).test(d.value)))
  assert.deepEqual(bad, [])
})

// Stylebook §9 называет этот инвариант дважды, а проверки у него не было: тест выше
// требует, чтобы токен в тёмном блоке ПРИСУТСТВОВАЛ, но не чтобы значения
// совпадали. Односторонняя правка — самая вероятная ошибка в этом файле, и
// самая трудная для опознания: «тёмная» руками при светлой системе
// выглядит чуть иначе, чем тёмная система, а оба блока по отдельности
// выглядят правильными. Сравниваются и значения, и набор свойств целиком,
// поэтому color-scheme: dark тоже обязан стоять в обоих.
// ponytail: порядок объявлений не сравнивается (списки сортируются) —
// инвариант Stylebook §9 про значения, а не про строки; усложнять, если блоки начнут
// расходиться порядком настолько, что их станет трудно читать рядом.
function themeDecls(body: string): string[] {
  return [...body.matchAll(/([-\w]+)\s*:\s*([^;]+);/g)]
    .map((m) => `${m[1]}: ${m[2].replace(/\s+/g, ' ').trim()}`)
    .sort()
}

test('both dark blocks declare the same values, not merely the same token names', () => {
  const media = themeDecls(mediaDark())
  const manual = themeDecls(block(DARK))
  assert.ok(media.length >= TOKENS.length, `разбор тёмного блока сломан: ${media.length}`)
  assert.deepEqual(media, manual)
})

// Инвариант «код = макет»: значения обеих тем в styles.css буква в букву те же,
// что в docs/design/glass-mockup.html (спецификация называет макет источником).
// Тёмный сверяется дважды — ручной блок и media, — чтобы правка одного из них
// без макета не прошла. Макет пишут без пробелов после двоеточий и по нескольку
// токенов в строке, поэтому сравнение идёт по разобранным объявлениям.
const mockupBlocks = findBlocks(mockupHtml.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '')
function mockupTheme(sel: string): string[] {
  const hit = mockupBlocks.filter((b) => b.selector === sel)
  assert.equal(hit.length, 1, `в макете блок ${sel} найден ${hit.length} раз`)
  return themeDecls(hit[0].body)
}

// --scrim — единственный токен сверх макета: подложки модалки в нём нет
// (Stylebook §5, «Модалка»); значение проверено отдельным тестом ниже.
const noScrim = (d: string[]) => d.filter((x) => !x.startsWith('--scrim:'))

test('светлая тема в коде совпадает с макетом значение в значение', () => {
  const mock = mockupTheme(LIGHT)
  assert.ok(mock.length >= TOKENS.length, `разбор макета сломан: ${mock.length}`)
  assert.deepEqual(noScrim(themeDecls(block(LIGHT))), mock)
})

test('тёмная тема в коде (ручная и под media) совпадает с макетом значение в значение', () => {
  const mock = mockupTheme(DARK)
  assert.ok(mock.length >= TOKENS.length, `разбор макета сломан: ${mock.length}`)
  assert.deepEqual(noScrim(themeDecls(block(DARK))), mock)
  assert.deepEqual(noScrim(themeDecls(mediaDark())), mock)
})

// Список исключений здесь пуст и пополняться не должен: единственное, что
// вызывающий пропускает, — блоки токенов (':root'), где цвета объявляются
// литералами по замыслу. Литерал в компоненте — не «пока не дошли», а ошибка:
// тема тихо разъедется. Нужен новый цвет — заводите токен в Stylebook §2.
test('no literal colours outside the token blocks', () => {
  assert.deepEqual(findColorLiterals(css, { ignore: TOKEN_BLOCK_SELECTORS }), [])
})

// Тело закрашено по padding-box слоем --surface, кромка — слоем --rim по
// border-box: так граница получается градиентной без лишнего элемента.
test('the chassis paints its own background — the window is transparent', () => {
  const fills = findDeclarations(css, 'background').filter((d) => d.selector === '.chassis')
  assert.equal(fills.length, 1, 'нет правила .chassis с background')
  assert.match(fills[0].value, /^var\(--surface\) padding-box, var\(--rim\) border-box$/)
})

// Стекло здесь нарисованное (градиент, кромка, блик), а не настоящее: размытие
// того, что за окном Tauri, дорого и в прозрачном окне не работает как задумано.
test('backdrop-filter не применяется: стекло нарисованное, не настоящее', () => {
  assert.deepEqual(findDeclarations(css, 'backdrop-filter'), [])
  assert.deepEqual(findDeclarations(css, '-webkit-backdrop-filter'), [])
})

test('live numbers do not jitter', () => {
  for (const sel of ['.slider-value', '.nav-download-percent']) {
    const hit = findDeclarations(css, 'font-variant-numeric').filter((d) => d.selector === sel)
    assert.equal(hit.length, 1, `нет правила ${sel} с font-variant-numeric`)
    assert.match(hit[0].value, /tabular-nums/, sel)
  }
})

// Правила используют токены, объявленные хоть в одном блоке тем или в обычном
// :root. Моста синонимов старых имён больше нет: каждое имя в правиле — токен
// из этого слоя или локальное свойство самого компонента.
//
// Локальное кастомное свойство (`.chassis { --rimw: 1.5px }`) — не токен темы:
// его объявляет само правило компонента, и оно законно, пока им пользуется то
// же правило или его потомки и псевдоэлементы (`.chassis::before`). Отличает
// локальное от токена место объявления: вне блоков токенов — локальное.
// Хозяин сравнивается с границей (selectorOwns): `.slider-row` — не потомок
// `.slider`. Опечатка в имени и свойство, которое ждёт, что его объявят где-то
// в другом месте, по-прежнему не проходят.
test('every token the rules use is declared somewhere in the token layer', () => {
  const declared = tokenLayerNames(css)
  const local = localProps(css)
  const used = new Set(findAllDeclarations(css).flatMap((d) => varNames(d.value)))
  assert.deepEqual([...used].filter((v) => !declared.has(v) && !local.has(v)), [])
})

test('в блоках токенов не осталось синонимов старых имён', () => {
  const old = /^--(?:bg|bg-raised|bg-sunken|fill|fill-hover|fill-active|fill-selected|solid|solid-hover|solid-active|solid-ink|line-strong|shadow-window|shadow-card|danger)$/
  assert.deepEqual([...tokenLayerNames(css)].filter((n) => old.test(n)), [])
  assert.deepEqual([...new Set(findAllDeclarations(css).flatMap((d) => varNames(d.value)))].filter((n) => old.test(n)), [])
})

test('a local custom property is used only where it is declared, and the detector is not blind', () => {
  const local = localProps(css)
  assert.ok(local.has('--rimw'), 'локальное --rimw пластины не опознано: тест слеп')
  assert.ok(!tokenLayerNames(css).has('--rimw'), '--rimw объявлено и как токен темы')
  assert.deepEqual(localPropStrays(css), [])
})

// Красный не заливает поверхность ни напрямую, ни через алиас. Единственная
// законная красная «заливка» — столбик дорожки записи: он красится currentColor,
// а красным делает его color у .levels.rec. Чтобы это не стало лазейкой, оба
// конца закрыты именованным списком: заливка currentColor/color-mix допустима
// только у селектора из CURRENT_COLOUR_FILL, а красный в color — только у
// RED_TEXT_COLOUR. Оба селектора обязаны существовать, иначе список протух.
// Цвет не разворачивается статически: это считало бы каскад и сломалось бы на
// первом наследовании.
const CURRENT_COLOUR_FILL = ['.overlay .level']
const RED_TEXT_COLOUR = ['.overlay .levels.rec']

test('colour never fills a surface: --rec and --rec-text are never a background, aliases included', () => {
  assert.deepEqual(redFills(css), [])
})

test('заливка currentColor или color-mix — только у закрытого списка, красный color — только у дорожки', () => {
  const dynamic = fillDecls(css).filter((d) => /currentColor|color-mix\(/i.test(d.value)).map((d) => d.selector)
  assert.deepEqual(dynamic.filter((sel) => !CURRENT_COLOUR_FILL.includes(sel)), [])
  for (const sel of CURRENT_COLOUR_FILL) {
    assert.ok(dynamic.includes(sel), `в списке ${sel}, но заливки currentColor у него нет`)
  }
  const redColour = findDeclarations(css, 'color')
    .filter((d) => usesAny(d.value, aliasesOf(css, '--rec')))
    .map((d) => d.selector)
  for (const sel of RED_TEXT_COLOUR) {
    assert.ok(redColour.includes(sel), `в списке ${sel}, но красного color у него нет`)
  }
  assert.deepEqual(redColour.filter((sel) => !RED_TEXT_COLOUR.includes(sel)), [])
})

// Сплошная заливка акцентом ровно одна: --accent-2 красит только переключатель
// во включённом состоянии (.sw.on; в настройках — :checked). Главная кнопка
// стеклянная. Тонкий --accent (дорожки, шкалы, бегунок) остаётся законным, а
// сплошным только --accent-2. Сторож смотрит и на фон, и на рамку и контур, и
// на inset-тень (тот же сплошной фон другим свойством).
test('алиасы --accent-2 выводятся, и вывод не слеп', () => {
  const a = aliasesOf(css, '--accent-2')
  assert.deepEqual(a, ['--accent-2'], 'в файле нет алиасов --accent-2, а вывод нашёл')
  const fixture = '.x { --Tint: var(--accent-2) } .y { --t2: var(--TINT) }'
  assert.ok(aliasesOf(fixture, '--accent-2').includes('--tint'), 'алиас с заглавной буквой не опознан')
  assert.ok(aliasesOf(fixture, '--accent-2').includes('--t2'), 'алиас алиаса не опознан')
  assert.ok(!aliasesOf(fixture, '--accent-2').includes('--accent'))
})

test('сплошная заливка акцентом ровно одна: --accent-2 заливает только переключатель «включено»', () => {
  assert.deepEqual(accent2Strays(css), [])
  const onSwitch = paintDecls(css).filter((d) => /\.sw\.on\b/.test(d.selector) && usesAny(d.value, ['--accent-2']))
  assert.ok(onSwitch.length > 0, 'у .sw.on нет заливки --accent-2: тест слеп')
})

// Главная кнопка: отрицательная проверка (нет цветной заливки, и по алиасам) и
// положительная (она стеклянная: фон --ctl-hover, рамка --ctl-line, подсветка
// --gloss-edge, линия --rim-hot; светлая — --pop). Одной отрицательной мало:
// фон --accent-soft или --surface-2 в её список цветных не входит.
test('у главной кнопки нет цветной заливки: она стеклянная, а не акцентная', () => {
  assert.ok(fillDecls(css).some((d) => /\.primary\b/.test(d.selector)), 'ни одного фона у .primary: тест слеп')
  assert.deepEqual(primaryColouredFills(css), [])
})

test('главная кнопка стеклянная: --ctl-hover в тёмной, --pop в светлой (оба исполнения светлой)', () => {
  assert.deepEqual(primaryGlassProblems(css), [])
})

// Stylebook §8: красным становится подтверждение в модальном окне — текст и
// подпись кнопки, которую нажимают. Заливка кнопки при этом нейтральная:
// Stylebook §10 не красит кнопку. Кнопка «Clear all» в самой истории
// (.mw-history-clear) остаётся нейтральной целиком — там отказаться уже негде,
// модалка впереди. Роль «опасное» — --rec-text.
const DANGER_COLOUR = /^var\(--rec-text\)$/

test('опасное действие красит подпись, а не заливку', () => {
  for (const sel of ['.modal-text-danger', '.modal-actions button.modal-confirm-danger']) {
    const colour = findDeclarations(css, 'color').filter((d) => d.selector === sel)
    assert.equal(colour.length, 1, `нет правила ${sel} с color`)
    assert.match(colour[0].value, DANGER_COLOUR, sel)
  }
  // и всё, что называется опасным, — любым именем с danger, а не списком
  const dangerous = [...new Set(findAllDeclarations(css).map((d) => d.selector))]
    .filter((s) => /danger/.test(s) && !/^:root/.test(s))
  assert.ok(dangerous.length > 0, 'ни одного danger-селектора: тест слеп')
  const fills = fillDecls(css).filter((d) => dangerous.includes(d.selector))
  assert.deepEqual(fills, [])
  const clear = findAllDeclarations(css).filter((d) => /mw-history-clear$/.test(d.selector))
  assert.ok(clear.length > 0, 'нет правила *mw-history-clear')
  assert.deepEqual(clear.filter((d) => /--rec/.test(d.value)), [])
})

test('модалка — всплывающее: --pop, --pop-line, --pop-drop, радиус из набора, без красной заливки', () => {
  const get = (prop: string) => findDeclarations(css, prop).filter((d) => d.selector === '.modal').map((d) => d.value)
  assert.deepEqual(get('background'), ['var(--pop)'])
  assert.deepEqual(get('border'), ['1px solid var(--pop-line)'])
  assert.deepEqual(get('box-shadow'), ['var(--pop-drop)'])
  assert.deepEqual(get('border-radius'), ['var(--r-card)'])
  assert.deepEqual(get('width'), ['290px'])
})

// Подложка модалки: затемнение, а не подсвет. До этого теста её молча перевели
// на --surface-2 (4% голубого), и карточка --pop в тёмной теме слилась с панелью.
test('подложка модалки залита --scrim, а --scrim объявлен в каждом из трёх блоков тем', () => {
  const bg = findDeclarations(css, 'background').filter((d) => d.selector === '.modal-backdrop').map((d) => d.value)
  assert.deepEqual(bg, ['var(--scrim)'])
  for (const [name, body] of [['светлый', block(LIGHT)], ['тёмный', block(DARK)], ['media', mediaDark()]] as const) {
    assert.match(body, /--scrim:\s*rgba\(0,\s*0,\s*0,\s*\.\d+\)/, `--scrim не объявлен в блоке «${name}»`)
  }
})

// Чип рисуется поверх прозрачного select (opacity:0): нативное кольцо фокуса не
// видно, поэтому кольцо обязано быть у самого чипа.
test('у чипа есть видимый фокус с клавиатуры: кольцо на .chip через :has(.chip-select:focus-visible)', () => {
  const ring = findAllDeclarations(css).filter(
    (d) => /\.chip:has\(\.chip-select:focus-visible\)/.test(d.selector) && d.prop === 'outline',
  )
  assert.equal(ring.length, 1)
  assert.match(ring[0].value, /^2px solid var\(--accent-soft-line\)$/)
})
