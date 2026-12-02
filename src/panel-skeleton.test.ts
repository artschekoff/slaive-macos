import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { findBlocks, findDeclarations } from './css-tokens.ts'
import { overlayHeight, overlayRowHeights, trackWidth, CH_PX } from './panel-metrics.ts'
import { escapeAction, vimCloseAction } from './overlay-escape.ts'
import { formatTrackTime } from './format.ts'
import { redFills } from './style-guards.ts'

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
  assert.deepEqual(redFills(css), [])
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

// Порядок веток Escape проверяется вызовом, а не поиском текста: перенос ветки
// меню ниже «редактор в фокусе» ломает поведение, и регулярка по исходнику этого
// не видела. Сама функция — overlay-escape.ts; что Overlay.tsx ею пользуется на
// обоих путях (всплытие и vim-экшен), проверяют последние два утверждения.
test('первый Escape закрывает меню, а не панель: и на всплытии, и в vim-экшене', () => {
  const base = { accessModal: false, permissionPane: false, menuOpen: false, editorFocused: false }
  // меню открыто, фокус в редакторе — всё равно закрывается меню
  assert.equal(escapeAction({ ...base, menuOpen: true, editorFocused: true }), 'close-menu')
  assert.equal(escapeAction({ ...base, menuOpen: true }), 'close-menu')
  // меню закрыто: фокус в редакторе — решает vim, иначе закрывается панель
  assert.equal(escapeAction({ ...base, editorFocused: true }), 'leave-to-editor')
  assert.equal(escapeAction(base), 'hide-panel')
  // модальные слои закрываются раньше меню
  assert.equal(escapeAction({ ...base, accessModal: true, menuOpen: true, editorFocused: true }), 'close-access-modal')
  assert.equal(escapeAction({ ...base, permissionPane: true, menuOpen: true }), 'close-permission-pane')
  // vim-экшен slaiveClose: то же правило без модальных слоёв
  assert.equal(vimCloseAction(true), 'close-menu')
  assert.equal(vimCloseAction(false), 'hide-panel')
  // Overlay.tsx зовёт именно эти функции, а не держит свою копию порядка
  assert.match(overlay, /escapeAction\(\{[^}]*menuOpen: menuOpenRef\.current[^}]*\}\)/)
  assert.match(overlay, /vimActionTargets\.onClose = \(\) =>\s*vimCloseAction\(menuOpenRef\.current\)/)
})

// Ранний return между чтением фокуса и вызовом escapeAction обходит функцию
// целиком: порядок внутри неё цел, а Escape уже не доходит до меню.
test('до escapeAction в обработчике клавиш нет ни return, ни чужих условий', () => {
  const from = overlay.indexOf('\n', overlay.indexOf('const editorFocused'))
  const to = overlay.indexOf('escapeAction({')
  assert.ok(from > 0 && to > from, 'не нашёл участок обработчика')
  const gap = overlay.slice(from, to).replace(/if \(e\.key === 'Escape'\) \{/, '').replace(/switch \(/, '')
  assert.doesNotMatch(gap, /\breturn\b|\bif\b|\?|&&|\|\|/)
})

test('плашки уведомлений не добавляют строк: ни одной в потоке, все в стопке поверх', () => {
  assert.equal(overlay.includes('device-notice'), false)
  assert.equal(css.includes('device-notice'), false)
  const stack = overlay.slice(overlay.indexOf('overlay-toasts"'), overlay.indexOf('overlay-menu-scrim'))
  for (const name of ['deviceNotice', 'limitNotice', 'retranscribeError', 'refineError', 'replacedNotice']) {
    assert.ok(stack.includes(name), `${name} не в стопке`)
  }
})

const conf = JSON.parse(readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url), 'utf8'))
const overlayWindow = conf.app.windows.find((w: { label: string }) => w.label === 'overlay')

// Слагаемые читаются из styles.css (panel-metrics.ts): кромка 2 × --rimw, шапка
// (padding + чип), состояние (padding + микрофон), дорожка (padding + 44px),
// поле (padding + рамки + 74px), кнопки (padding + .btn). Правка любого padding
// или высоты в CSS меняет сумму и роняет этот тест, пока не поправлен конфиг.
test('высота окна в конфиге совпадает с расчётом по стилям (line-height 1.45 у body)', () => {
  const { rim, rows } = overlayRowHeights(css)
  assert.equal(rim, 3)
  assert.deepEqual(Object.keys(rows), ['chrome', 'status', 'levels', 'field', 'actions'])
  assert.equal(overlayWindow.height, Math.ceil(overlayHeight(css)))
})

test('живая дорожка держит около шести секунд, а не столько, сколько влезло при толстых столбиках', () => {
  const src = read('Overlay.tsx')
  const w = Number(src.match(/const BAR_WIDTH_PX = ([\d.]+)/)?.[1])
  const g = Number(src.match(/const BAR_GAP_PX = ([\d.]+)/)?.[1])
  // ширина дорожки считается из styles.css: окно − кромка − поля − Play − зазоры − время
  const seconds = (trackWidth(css, overlayWindow.width) / (w + g)) * 0.05
  assert.ok(seconds >= 5.5 && seconds <= 7, `охват ${seconds.toFixed(1)} с`)
})

// Потолок накопленного звука — 600 с (audio.rs), и до него дорожка живёт:
// запись «10:00» и воспроизведение «10:00 / 10:00». Худшая подпись обязана
// влезть в ширину времени, иначе она выезжает на гистограмму.
test('время дорожки влезает в свою ширину при потолке записи в десять минут', () => {
  const rust = readFileSync(new URL('../src-tauri/src/audio.rs', import.meta.url), 'utf8')
  const ceilingSecs = Number(rust.match(/MAX_SESSION_SAMPLES: usize = (\d+) \* WHISPER_SAMPLE_RATE/)?.[1])
  assert.ok(ceilingSecs >= 600, `потолок в audio.rs не найден или меньше десяти минут: ${ceilingSecs}`)
  const worst = formatTrackTime(ceilingSecs, ceilingSecs)
  assert.equal(worst, '10:00 / 10:00')
  // Ширины знаков Inter 11px, в единицах ch (ширина «0»; цифры у tabular-nums
  // одинаковы): двоеточие .44, пробел .45, косая .6 — с запасом вверх.
  const ch = [...worst].reduce((w, c) => w + (/\d/.test(c) ? 1 : c === ':' ? 0.44 : c === ' ' ? 0.45 : 0.6), 0)
  const set = Number(findDeclarations(css, 'width').find((d) => d.selector === '.overlay .levels-time')?.value.match(/^([\d.]+)ch$/)?.[1])
  assert.ok(Number.isFinite(set), 'у .levels-time нет ширины в ch')
  assert.ok(set >= ch, `ширина ${set}ch меньше подписи «${worst}» (~${ch.toFixed(1)}ch, ${(ch * CH_PX).toFixed(0)}px)`)
  // и дорожка при этом остаётся в границах охвата ~6 с: время шире — гистограмма уже
  assert.ok(trackWidth(css, overlayWindow.width) > 250)
})

test('панель скрывается через hidePanel, и он сбрасывает меню', () => {
  assert.match(overlay, /const hidePanel = \(\) => \{\s*setMenu\(false\)\s*hideOverlay\(\)/)
  assert.equal((overlay.match(/hideOverlay\(\)/g) ?? []).length, 1)
  assert.match(overlay, /visibilitychange/)
})

// Скрытие со стороны Rust (после Paste, хоткей) hidePanel не проходит, а стреляет
// ли visibilitychange в скрытом окне WKWebView, неизвестно. Надёжный путь —
// событие от Rust при ПОКАЗЕ; имя события обязано совпасть на обеих сторонах.
test('меню сбрасывается при показе панели: событие от Rust слушает панель', () => {
  const rust = readFileSync(new URL('../src-tauri/src/commands.rs', import.meta.url), 'utf8')
  const name = rust.match(/const EVENT_OVERLAY_SHOWN: &str = "([^"]+)"/)?.[1]
  assert.ok(name, 'в commands.rs нет EVENT_OVERLAY_SHOWN')
  const show = rust.slice(rust.indexOf('pub fn show_overlay'), rust.indexOf('fn focus_overlay'))
  assert.match(show, /w\.show\(\);[\s\S]*emit_to\("overlay", EVENT_OVERLAY_SHOWN/, 'show_overlay не шлёт событие после show()')
  assert.match(overlay, new RegExp(`listen\\('${name}', \\(\\) => setMenu\\(false\\)\\)`))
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

// Меню «⋯» заявляет aria-haspopup="menu", значит отключённость пункта обязана
// читаться не только по классу .off (opacity). Условие то же, что у .off.
test('пункты меню «⋯», бывающие недоступными, несут aria-disabled с тем же условием, что .off', () => {
  const items = [...overlay.matchAll(/role="menuitem"\s+(aria-disabled=\{([^}]+)\}\s+)?className=\{(\w+) \? undefined : 'off'\}|role="menuitem"\s+(aria-disabled=\{([^}]+)\}\s+)?className=\{(\w+) \? 'off' : undefined\}/g)]
  assert.equal(items.length, 3)
  for (const m of items) assert.ok(m[1] || m[4], 'у пункта с .off нет aria-disabled')
})
