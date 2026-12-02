import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findBlocks, findDeclarations } from './css-tokens.ts'

// Node не грузит .tsx, поэтому панель разбирается по исходнику: без
// комментариев, чтобы слово из прозы не засчиталось за слово в разметке.
const read = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), 'utf8')
const css = read('styles.css')
const overlay = read('Overlay.tsx')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/(^|[^:])\/\/.*$/gm, '$1')

// Тело правила по точному селектору; ровно одно, иначе победил бы последнее.
function rule(src: string, selector: string): string {
  const hits = findBlocks(src).filter((b) =>
    b.selector.split(',').map((x) => x.trim()).includes(selector),
  )
  assert.equal(hits.length, 1, `правило ${selector} найдено ${hits.length} раз`)
  return hits[0].body
}

test('поле держит фиксированную высоту: длинный текст прокручивается, а не растит окно', () => {
  const r = rule(css, '.overlay .transcript-field')
  assert.match(r, /height:\s*74px/)
  assert.match(r, /overflow:\s*auto/)
})

test('шапка не переносится: длинное имя источника и длинный язык не растят окно', () => {
  assert.match(rule(css, '.overlay-chrome'), /flex-wrap:\s*nowrap/)
  assert.match(rule(css, '.src-name'), /text-overflow:\s*ellipsis/)
  assert.match(rule(css, '.chip-text'), /text-overflow:\s*ellipsis/)
})

test('полоса шлифовки и тост лежат поверх, а не добавляют строку', () => {
  assert.match(rule(css, '.refine-bar'), /position:\s*absolute/)
  assert.match(rule(css, '.overlay-toasts'), /position:\s*absolute/)
  assert.match(rule(css, '.overlay-menu'), /position:\s*absolute/)
})

test('бейдж ON AIR снят', () => {
  assert.equal(/onair|ON AIR/i.test(read('Overlay.tsx')), false)
  assert.equal(/onair/i.test(css), false)
})

test('дорожка уровня 44px и поле 74px: каркас одной высоты во всех состояниях', () => {
  assert.match(rule(css, '.overlay .levels'), /height:\s*44px/)
  assert.match(rule(css, '.overlay .transcript-field'), /height:\s*74px/)
})

test('столбики в коде и в стилях одной ширины и шага: от них JS считает вместимость', () => {
  const w = Number(read('Overlay.tsx').match(/const BAR_WIDTH_PX = ([\d.]+)/)?.[1])
  const g = Number(read('Overlay.tsx').match(/const BAR_GAP_PX = ([\d.]+)/)?.[1])
  assert.match(rule(css, '.overlay .level'), new RegExp(`flex:\\s*0 0 ${w}px`))
  assert.match(rule(css, '.overlay .levels'), new RegExp(`gap:\\s*${g}px`))
})

test('красное — кольцо микрофона и столбики записи, и ни одной красной заливки', () => {
  assert.match(rule(css, '.overlay .mic.live'), /--rec-soft/)
  assert.match(rule(css, '.overlay .levels.rec'), /color:\s*var\(--rec\)/)
  const fills = ['background', 'background-color'].flatMap((p) => findDeclarations(css, p))
  assert.deepEqual(
    fills.filter((d) => /var\(--(rec|danger)\)/.test(d.value)).map((d) => d.selector),
    [],
  )
})

test('язык и перевод — чипы в шапке, а не строка селектов под полем', () => {
  const chrome = overlay.slice(overlay.indexOf('overlay-chrome'), overlay.indexOf('overlay-status'))
  assert.ok(chrome.includes('langForceRef'), 'чип языка не в шапке')
  assert.ok(chrome.includes('onTargetLanguageChange'), 'чип перевода не в шапке')
  assert.equal((chrome.match(/className=\{`chip/g) ?? []).length, 2)
  assert.equal(overlay.includes('lang-row'), false)
})

test('редкое уходит под «⋯»: Follow, Journal, переспросить, роль — не в ряду кнопок', () => {
  const actions = overlay.slice(overlay.indexOf('overlay-actions'), overlay.indexOf('overlay-toast'))
  assert.ok(actions.includes('onPaste') && actions.includes('onCopy'))
  assert.equal(/onFollow|onJournal|roleSelectRef/.test(actions), false)
  const menu = overlay.slice(overlay.indexOf('overlay-menu"'))
  for (const name of ['onFollow', 'onJournal', 'langForceRef', 'roleSelectRef']) {
    assert.ok(menu.includes(name), `в меню нет ${name}`)
  }
})

test('уведомление с Undo всплывает тостом и уходит само', () => {
  assert.match(overlay, /className="toast float overlay-toast"/)
  assert.match(overlay, /setTimeout\(\(\) => setReplaced\(null\), OVERLAY_TOAST_MS\)/)
})

test('шапка двигает окно, и у окна есть на это право', () => {
  const chromeTag = overlay.match(/<div className="overlay-chrome"[^>]*>/)?.[0] ?? ''
  assert.match(chromeTag, /data-tauri-drag-region/)
  assert.match(overlay, /className="overlay-spring" data-tauri-drag-region/)
  const caps = JSON.parse(readFileSync(new URL('../src-tauri/capabilities/default.json', import.meta.url), 'utf8'))
  assert.ok(caps.permissions.includes('core:window:allow-start-dragging'))
  assert.ok(caps.windows.includes('overlay'))
})

test('первый Escape закрывает меню, а не панель: и на всплытии, и в vim-экшене', () => {
  assert.match(overlay, /if \(menuOpenRef\.current\) \{\s*setMenu\(false\)\s*return\s*\}/)
  assert.match(overlay, /vimActionTargets\.onClose = \(\) => \(menuOpenRef\.current \? setMenu\(false\) : hidePanel\(\)\)/)
})

test('плашки уведомлений не добавляют строк: ни одной в потоке, все в стопке поверх', () => {
  assert.equal(overlay.includes('device-notice'), false)
  assert.equal(css.includes('device-notice'), false)
  const stack = overlay.slice(overlay.indexOf('overlay-toasts"'), overlay.indexOf('overlay-menu-scrim'))
  for (const name of ['deviceNotice', 'limitNotice', 'retranscribeError', 'refineError', 'replacedNotice']) {
    assert.ok(stack.includes(name), `${name} не в стопке`)
  }
})

test('высота окна в конфиге совпадает с расчётом по стилям (line-height 1.45 у body)', () => {
  const conf = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'))
  const win = conf.app.windows.find((w: { label: string }) => w.label === 'overlay')
  // 3 кромка + 39.95 шапка + 41 состояние + 53 дорожка + 90 поле + 48.4 кнопки
  assert.equal(win.height, Math.ceil(3 + 39.95 + 41 + 53 + 90 + 48.4))
})

test('живая дорожка держит около шести секунд, а не столько, сколько влезло при толстых столбиках', () => {
  const src = read('Overlay.tsx')
  const w = Number(src.match(/const BAR_WIDTH_PX = ([\d.]+)/)?.[1])
  const g = Number(src.match(/const BAR_GAP_PX = ([\d.]+)/)?.[1])
  // дорожка ~313px: 440 - кромка 3 - поля 22 - Play 22 - зазоры 18 - время 9ch (~63)
  const seconds = (313 / (w + g)) * 0.05
  assert.ok(seconds >= 5.5 && seconds <= 7, `охват ${seconds.toFixed(1)} с`)
})

test('панель скрывается через hidePanel, и он сбрасывает меню', () => {
  assert.match(overlay, /const hidePanel = \(\) => \{\s*setMenu\(false\)\s*hideOverlay\(\)/)
  assert.equal((overlay.match(/hideOverlay\(\)/g) ?? []).length, 1)
  assert.match(overlay, /visibilitychange/)
})

// ---- Главное окно (зад. 7) ----
const mainSrc = read('MainWindow.tsx')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
  .replace(/(^|[^:])\/\/.*$/gm, '$1')
const ROW = ".main-window .action-grid[role='listbox'] button[role='option']"

test('главное окно не меняет высоту при смене внутренней панели', () => {
  assert.match(rule(css, '.mw-panel-stack'), /min-height:\s*min\(296px,\s*calc\(100vh - 242px\)\)/)
  assert.match(rule(css, ".main-window .action-grid[role='listbox']"), /max-height:\s*min\(296px,\s*calc\(100vh - 242px\)\)/)
})

test('формат вставки — чип в шапке рядом с языком, а не три кнопки в ряд', () => {
  const head = mainSrc.slice(mainSrc.indexOf('mw-source-row'), mainSrc.indexOf('mw-editor-row'))
  assert.equal((head.match(/className=\{`chip/g) ?? []).length + (head.match(/className="chip"/g) ?? []).length, 2)
  assert.ok(head.includes('aria-label="Paste format"') && head.includes('chooseFormat'))
  assert.equal(/mw-format|mw-lang/.test(mainSrc), false)
  assert.equal(/mw-format|mw-lang/.test(css), false)
})

test('наведение на строку стоит в файле ДО выбранной: активная строка не гаснет под мышью', () => {
  const blocks = findBlocks(css)
  const at = (sel: string) => blocks.findIndex((b) => b.selector === sel)
  const hover = at(`${ROW}:not(:disabled):hover`)
  const active = at(`${ROW}:not(:disabled):active`)
  const selected = at(`${ROW}.is-selected:not(:disabled)`)
  assert.ok(hover >= 0 && active >= 0 && selected >= 0, 'нет одного из трёх правил')
  assert.ok(hover < selected && active < selected, 'выбранная должна идти после наведения и нажатия')
  assert.match(blocks[selected].body, /background:\s*var\(--accent-soft\)/)
  assert.match(blocks[selected].body, /--accent-soft-line/)
})

test('строка списка — с разделителем --line, последняя без него', () => {
  assert.match(rule(css, ROW), /border-bottom:\s*1px solid var\(--line\)/)
  assert.match(rule(css, ROW), /font-size:\s*12\.5px/)
  const L = ".main-window .action-grid[role='listbox']"
  assert.match(rule(css, `${L} > button[role='option']:last-child`), /border-bottom-color:\s*transparent/)
  assert.match(rule(css, `${L} > .mw-recent:last-child > button[role='option']`), /border-bottom-color:\s*transparent/)
})

test('значок отключённой строки не красится второй раз: гаснет только opacity кнопки', () => {
  assert.equal(findBlocks(css).some((b) => /button:disabled \.mw-item-icon/.test(b.selector)), false)
  assert.match(rule(css, '.chassis button:disabled'), /opacity:\s*0\.4/)
})
