import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findAllDeclarations, findDeclarations } from './css-tokens.ts'

// Окна настроек и первого запуска (задача 8). Компоненты .tsx Node не грузит,
// поэтому разметка читается с диска, а стили — через разбор css-tokens: тот же
// приём, что у остальных сторожей.
const read = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')
const strip = (src: string) =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
const css = read('styles.css')
const settingsTsx = strip(read('Settings.tsx'))
const controlsTsx = strip(read('SettingsControls.tsx'))
const setupTsx = strip(read('SetupWindow.tsx'))

// Значение свойства у правила с ТОЧНО таким селектором; ровно одно объявление.
// Подстрока селектора здесь не годится: `.settings-nav` нашло бы и
// `.settings-nav-item`, и тест проходил бы, пока свойство держит сосед.
function one(selector: string, prop: string): string {
  const hit = findDeclarations(css, prop).filter((d) => d.selector === selector)
  assert.equal(hit.length, 1, `правило ${selector} с ${prop}: найдено ${hit.length}`)
  return hit[0].value
}

// --- Рост панели, а не окна ---------------------------------------------------

test('во время загрузки модели разрастается панель, а не окно: у столбца своя прокрутка', () => {
  assert.match(one('.settings-nav', 'overflow-y'), /^auto$/)
})

// Одного overflow-y мало: без min-height: 0 у grid-ячейки столбец не сжимается
// ниже содержимого и всё равно растягивает строку сетки — то есть окно.
// Подряд цепочка: окно режет (.settings), ячейка сжимается (.settings-nav,
// .settings-pane), прокручивается панель (.settings-body).
test('цепочка «окно режет, ячейка сжимается, панель листается» цела', () => {
  assert.match(one('.settings', 'overflow'), /^hidden$/)
  assert.match(one('.settings', 'height'), /^100vh$/)
  assert.match(one('.settings-nav', 'min-height'), /^0$/)
  assert.match(one('.settings-pane', 'min-height'), /^0$/)
  assert.match(one('.settings-body', 'overflow-y'), /^auto$/)
  assert.match(one('.settings-body', 'min-height'), /^0$/)
})

// --- Выбранный раздел и строки ------------------------------------------------

test('выбранный раздел — --accent-soft с кольцом --accent-soft-line, как строка главного окна', () => {
  const sel = findDeclarations(css, 'background').filter((d) => d.selector.includes('.settings-nav-item.selected'))
  assert.ok(sel.length > 0, 'нет заливки у выбранного раздела')
  for (const d of sel) assert.equal(d.value, 'var(--accent-soft)')
  const ring = findDeclarations(css, 'box-shadow').filter((d) => d.selector.includes('.settings-nav-item.selected'))
  assert.ok(ring.length > 0 && ring.every((d) => /inset 0 0 0 1px var\(--accent-soft-line\)/.test(d.value)))
})

test('строка параметра делится линией --line, подпись под ней — 11.5px --ink-2', () => {
  assert.equal(one('.srow', 'border-bottom'), '1px solid var(--line)')
  assert.equal(one('.srow:last-child', 'border-bottom'), '0')
  assert.equal(one('.sub', 'font-size'), '11.5px')
  assert.equal(one('.sub', 'color'), 'var(--ink-2)')
  assert.equal(one('.srow', 'font-size'), '12.5px')
  assert.equal(one('.srow', 'color'), 'var(--ink)')
})

test('карточка модели — --surface-2 с рамкой --line, текущая — --accent-soft, полоса — --accent', () => {
  assert.equal(one('.model-row', 'background'), 'var(--surface-2)')
  assert.equal(one('.model-row', 'border'), '1px solid var(--line)')
  const active = findDeclarations(css, 'background').filter((d) => d.selector.includes('.model-row.active'))
  assert.ok(active.length > 0 && active.every((d) => d.value === 'var(--accent-soft)'))
  assert.equal(one('.settings progress::-webkit-progress-value', 'background'), 'var(--accent)')
  assert.equal(one('.settings progress', 'height'), '4px')
  assert.equal(one('.settings progress', 'background'), 'var(--ctl)')
})

// --- Одни элементы, а не их двойники ------------------------------------------

test('ползунок один: у .slider-row нет своего input[type=range], у .slider нет i и u', () => {
  const sels = [...new Set(findAllDeclarations(css).map((d) => d.selector))]
  assert.deepEqual(sels.filter((s) => /\.slider-row\s+input|(?<!:not\()\[type=['"]?range/.test(s)), [])
  assert.deepEqual(sels.filter((s) => /\.slider\s+[iu]\b/.test(s)), [])
  // и нарисован он ровно один раз: дорожка и бегунок — по одному правилу
  for (const sel of ['.slider::-webkit-slider-runnable-track', '.slider::-webkit-slider-thumb']) {
    assert.ok(sels.includes(sel), `нет правила ${sel}`)
  }
})

test('каждый ползунок окна — компонент Slider с классом .slider', () => {
  assert.doesNotMatch(settingsTsx, /type="range"/, 'в Settings.tsx голый input[type=range]')
  assert.equal((settingsTsx.match(/<Slider\b/g) ?? []).length, 3)
  assert.match(controlsTsx, /type="range"\s+className="slider"/)
  assert.equal((controlsTsx.match(/type="range"/g) ?? []).length, 1)
})

test('каждый переключатель окна — Switch на .sw, системного чекбокса в Settings нет', () => {
  assert.doesNotMatch(settingsTsx, /type="checkbox"/)
  assert.doesNotMatch(settingsTsx, /check-row/)
  assert.equal((settingsTsx.match(/<Switch\b/g) ?? []).length, 2)
  assert.match(controlsTsx, /checked \? 'sw on' : 'sw'/)
  assert.ok(findDeclarations(css, 'clip-path').some((d) => d.selector === '.sw-check'), 'нет правила .sw-check')
})

test('каждый список окна — select.sel, каждая кнопка — .btn (кроме пунктов столбца)', () => {
  const selects = [...settingsTsx.matchAll(/<select\b((?:[^>]|=>)*)>/g)]
  assert.ok(selects.length >= 5, 'селектов меньше пяти: разбор слеп')
  for (const m of selects) assert.match(m[1], /className="sel"/)
  for (const [name, src] of [['Settings.tsx', settingsTsx], ['SetupWindow.tsx', setupTsx]] as const) {
    const buttons = [...src.matchAll(/<button\b((?:[^>]|=>)*)>/g)]
    assert.ok(buttons.length > 0, `${name}: кнопок нет, разбор слеп`)
    for (const m of buttons) {
      assert.match(m[1], /className=(?:"[^"]*\bbtn\b|"settings-nav-item|\{`settings-nav-item)/, `${name}: кнопка без .btn`)
    }
  }
})

// --- Токены вместо моста и литералов -----------------------------------------

// Правила этих окон. Первое слово селектора решает, чьё оно; общие .btn, .sw,
// .mark, .sel объявлены задачей 5 и сюда не входят.
const OWNED = /^(?:\.settings|\.setup|\.srow|\.sub\b|\.model-|\.slider|\.sw-check|\.hk\b|\.capture|\.hotkey-capture|\.role-card|\.row-with-button|\.replace-row|\.download|\.dictionary|\.nav-download|\.disk-usage|\.ai-host|\.hint|\.err\b|\.ok\b|\.warn\b)/
const owned = () =>
  findAllDeclarations(css).filter((d) => d.selector.split(',').some((p) => OWNED.test(p.trim())))

// Мост синонимов старых имён (:root, помечен ponytail). Правила настроек и
// первого запуска с него ушли: после задачи 8 мост живёт ради чужих правил.
const BRIDGE = /var\(--(?:bg|bg-raised|bg-sunken|fill|fill-hover|fill-active|fill-selected|solid|solid-hover|solid-active|solid-ink|line-strong|shadow-window|shadow-card|danger)\)/

test('правила настроек и первого запуска не пользуются мостом синонимов', () => {
  assert.ok(owned().length > 60, `разбор слеп: ${owned().length} объявлений`)
  assert.deepEqual(
    owned().filter((d) => BRIDGE.test(d.value)).map((d) => `${d.selector}: ${d.prop}`),
    [],
  )
})

test('радиусы этих окон — только токены, веса — внутри 400–600', () => {
  for (const d of owned().filter((x) => x.prop === 'border-radius')) {
    assert.match(d.value, /^(?:var\(--r-[a-z]+\)|inherit|0)$/, `${d.selector}: ${d.value}`)
  }
  for (const d of owned().filter((x) => x.prop === 'font-weight')) {
    const w = Number(d.value)
    assert.ok(w >= 400 && w <= 600, `${d.selector}: вес ${d.value} вне 400–600`)
  }
})

test('текст мельче 14px берёт --ink-2; --ink-3 только у отключённого пункта списка', () => {
  const bad = owned()
    .filter((d) => d.prop === 'color' && d.value === 'var(--ink-3)')
    .map((d) => d.selector)
  assert.deepEqual(bad, ['.settings select option:disabled'])
})

// --- Первый запуск ------------------------------------------------------------

test('первый запуск: название 12.5px --ink, описание 11.5px --ink-2, линия между строками', () => {
  assert.equal(one('.setup-title', 'font-size'), '12.5px')
  assert.equal(one('.setup-title', 'color'), 'var(--ink)')
  assert.equal(one('.setup-detail', 'font-size'), '11.5px')
  assert.equal(one('.setup-detail', 'color'), 'var(--ink-2)')
  assert.equal(one('.setup-row', 'border-bottom'), '1px solid var(--line)')
})

test('строка проверки рисует метку компонентом Mark и не несёт класса .settings', () => {
  assert.match(setupTsx, /<Mark state=/)
  assert.doesNotMatch(setupTsx, /setup-mark/)
  assert.doesNotMatch(setupTsx, /className="[^"]*\bsettings\b/)
})

// Лишняя скобка после правки правил — тихая беда: css-tokens разбирает файл
// терпимо и остаётся зелёным, а сборка (postcss) падает. Скобки считаются без
// комментариев и строк.
test('в styles.css скобки сходятся: сборка не упадёт на лишней }', () => {
  const bare = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"[^"\n]*"|'[^'\n]*'/g, '')
  let depth = 0
  for (const ch of bare) {
    depth += ch === '{' ? 1 : ch === '}' ? -1 : 0
    assert.ok(depth >= 0, 'закрывающая } без открывающей')
  }
  assert.equal(depth, 0, 'не все { закрыты')
})

// «Плашка хоткея» (Stylebook): комбинация — по плашке на клавишу, 11.5px --ink на
// --ctl с границей --ctl-line. Радиус из набора (--r-tile), не литерал.
test('комбинация в настройках рисуется плашками .hk, по одной на клавишу', () => {
  assert.equal(one('.hk span', 'font-size'), '11.5px')
  assert.equal(one('.hk span', 'color'), 'var(--ink)')
  assert.equal(one('.hk span', 'background'), 'var(--ctl)')
  assert.equal(one('.hk span', 'border'), '1px solid var(--ctl-line)')
  assert.equal(one('.hk span', 'border-radius'), 'var(--r-tile)')
  const capture = strip(read('ShortcutCapture.tsx'))
  assert.match(capture, /<span className="hk">/)
  assert.match(capture, /\.split\(' \+ '\)/)
  // слово для читалки — комбинация целиком, не набор отдельных «Cmd» и «C»
  assert.match(capture, /aria-label=\{capturing \? undefined : displayShortcut\(value\)\}/)
})
