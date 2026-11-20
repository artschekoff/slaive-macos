# Перевод интерфейса на новый язык оформления — план работ

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Перевести все четыре окна Слайва на язык оформления из гайда — нейтральная серая шкала без акцентного цвета, главное действие выделено формой, светлая и тёмная темы зеркальны и переключаются.

**Architecture:** Сначала появляется слой токенов в `:root` и чистый модуль выбора темы, потом настройка, которая им управляет, и только потом окна по одному переезжают с литеральных цветов на переменные. Порядок такой, потому что каждое окно после переезда обязано выглядеть правильно в обеих темах сразу, а это возможно только когда токены уже есть. Проверяется переезд не на глаз: модуль `css-tokens.ts` читает `styles.css` и находит объявления, где цвет записан литералом, а тест-храповик на каждой задаче сужает список ещё не переведённых мест, пока он не станет пустым.

**Tech Stack:** React 18 + TypeScript, Vite, CSS без препроцессора, Rust (tauri 2) для хранения настройки, тесты — встроенный `node --test`.

**Spec:** `docs/frontend-style-guide.md`

## Global Constraints

- Цвет, радиус и отступ в правилах компонентов — только `var(--…)` из §2 гайда. Литералов в компонентах быть не должно; единственное место с литералами — блоки токенов в `:root`.
- Цветных значений ровно два: `--rec` и `--danger`. Зелёного, жёлтого и синего в приложении нет (§8).
- Цвет никогда не заливает поверхность и не красит кнопку. Единственное исключение — бейдж ON AIR.
- `backdrop-filter` и полупрозрачные заливки поверх фона не используются нигде, кроме подложки модального слоя.
- Тёмные токены объявляются дважды — в `@media (prefers-color-scheme: dark)` под `:root:not([data-theme="light"])` и в `:root[data-theme="dark"]`. Оба блока держать рядом, значения в них одинаковые.
- Радиусы и отступы — только из набора §2. Промежуточных значений не вводить.
- Окно `overlay` прозрачное и без рамы (`transparent: true`), фон рисует `.chassis`. Любой новый фон задавать переменной.
- Теней на всё приложение две: `--shadow-window` и `--shadow-card`. Новых не добавлять.
- **Язык интерфейса.** `CLAUDE.md` требует русский, но весь существующий UI написан по-английски, и это зафиксировано комментарием в `settings-sections.ts:51`. Новые строки в этой работе пишутся **по-английски**, как соседний код; противоречие вынесено пользователю отдельным вопросом и этой работой не решается.
- Коммиты — обычные, без упоминаний Claude в любом виде.

## Review Focus

1. **Старый `settings.json` без поля `theme`.** Файл с прошлой версии обязан читаться, а тема — становиться `system`, а не падать и не обнулять остальные настройки. Тест в задаче 4.
2. **Системная тема переключилась, пока окно открыто.** macOS умеет менять оформление по расписанию; без подписки на `matchMedia` окно останется в старой теме до перезапуска. Тест в задаче 1 (`watchSystemTheme`), проверка руками — в задаче 4.
3. **Прозрачное окно панели.** У `overlay` нет рамы и фона от системы. Если `.chassis` не получит `background: var(--bg)`, панель станет видна насквозь — не «некрасиво», а нечитаемо. Тест в задаче 5.
4. **Ручной выбор темы против системной.** «Тёмная» при светлой системе работает только если тёмные токены продублированы в `[data-theme="dark"]`. Тест в задаче 3.
5. **Окно `setup`.** Гайд описывает три окна, а в `tauri.conf.json` их четыре. Непереведённое окно останется тёмным островом на светлом приложении. Тест в задаче 8.

---

## Структура файлов

| Файл | Ответственность |
|---|---|
| `src/theme.ts` (создать) | Чистый выбор темы: предпочтение + системный признак → итоговая тема; применение атрибута к корню документа. |
| `src/theme.test.ts` (создать) | Тесты к нему. |
| `src/css-tokens.ts` (создать) | Чистый разбор CSS: найти объявления, где цвет записан литералом, и объявления по имени свойства. |
| `src/css-tokens.test.ts` (создать) | Тесты к разборщику. |
| `src/styles-tokens.test.ts` (создать) | Храповик: читает `src/styles.css` и держит список ещё не переведённых селекторов. Сужается на каждой задаче. |
| `src/styles.css` | Блок токенов в `:root`; переезд всех правил на переменные. |
| `src/main.tsx` | Загрузка предпочтения и подписка на системную тему. |
| `src/api.ts` | Поле `theme` в `Settings`. |
| `src/settings-sections.ts` | Ключ `theme` в разделе Appearance. |
| `src/Settings.tsx` | Селектор темы в разделе Appearance. |
| `src-tauri/src/settings.rs` | Поле `theme` и его значение по умолчанию. |
| `src/action-icons.tsx` | Толщина штриха иконок. |
| `docs/frontend-style-guide.md` | Правка §7 под фактическую толщину штриха. |

---

### Задача 1: Выбор темы

**Files:**
- Create: `src/theme.ts`
- Test: `src/theme.test.ts`

**Interfaces:**
- Produces: `type ThemePreference = 'system' | 'light' | 'dark'`; `type Theme = 'light' | 'dark'`; `resolveTheme(pref: ThemePreference, systemDark: boolean): Theme`; `applyTheme(root: { setAttribute(n: string, v: string): void; removeAttribute(n: string): void }, pref: ThemePreference): void`; `watchSystemTheme(mql: { addEventListener(t: 'change', h: () => void): void; removeEventListener(t: 'change', h: () => void): void }, onChange: () => void): () => void`; `const THEME_PREFERENCES: readonly ThemePreference[]`.

- [ ] **Step 1: Написать падающий тест**

```ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveTheme, applyTheme, watchSystemTheme, THEME_PREFERENCES } from './theme.ts'

test('system follows the operating system', () => {
  assert.equal(resolveTheme('system', true), 'dark')
  assert.equal(resolveTheme('system', false), 'light')
})

test('explicit preference wins over the system', () => {
  assert.equal(resolveTheme('dark', false), 'dark')
  assert.equal(resolveTheme('light', true), 'light')
})

test('applyTheme writes data-theme only for an explicit preference', () => {
  const calls: string[] = []
  const root = {
    setAttribute: (n: string, v: string) => calls.push(`set ${n}=${v}`),
    removeAttribute: (n: string) => calls.push(`remove ${n}`),
  }
  applyTheme(root, 'dark')
  applyTheme(root, 'system')
  assert.deepEqual(calls, ['set data-theme=dark', 'remove data-theme'])
})

test('three preferences, system first', () => {
  assert.deepEqual([...THEME_PREFERENCES], ['system', 'light', 'dark'])
})

test('watchSystemTheme reacts to the system flipping, and unsubscribes', () => {
  let handler: (() => void) | null = null
  const mql = {
    addEventListener: (_t: 'change', h: () => void) => { handler = h },
    removeEventListener: (_t: 'change', h: () => void) => { if (handler === h) handler = null },
  }
  let fired = 0
  const stop = watchSystemTheme(mql, () => { fired += 1 })
  handler!()
  assert.equal(fired, 1)
  stop()
  assert.equal(handler, null)
})
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `npm test`
Expected: FAIL, `Cannot find module './theme.ts'`

- [ ] **Step 3: Реализовать `src/theme.ts`**

`applyTheme` при `system` снимает атрибут, а не пишет его: за системой следит CSS через `prefers-color-scheme`, и атрибут здесь означал бы ручной выбор. `resolveTheme` нужен не CSS, а коду, которому тема нужна значением. `watchSystemTheme` возвращает функцию отписки: окно настроек живёт дольше одного рендера, и подписка без снятия накапливалась бы при каждом открытии.

- [ ] **Step 4: Убедиться, что тест проходит**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: Коммит**

```bash
git add src/theme.ts src/theme.test.ts
git commit -m "feat: выбор темы — предпочтение, система и атрибут на корне"
```

---

### Задача 2: Разбор CSS на литеральные цвета

**Files:**
- Create: `src/css-tokens.ts`
- Test: `src/css-tokens.test.ts`

**Interfaces:**
- Produces: `type Declaration = { selector: string; prop: string; value: string }`; `findColorLiterals(css: string, opts?: { ignore?: readonly string[] }): Declaration[]`; `findDeclarations(css: string, prop: string): Declaration[]`.
- `ignore` — список селекторов; объявление пропускается, если его селектор содержит любую из строк списка.

- [ ] **Step 1: Написать падающий тест**

```ts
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
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `npm test`
Expected: FAIL, `Cannot find module './css-tokens.ts'`

- [ ] **Step 3: Реализовать `src/css-tokens.ts`**

Разбор без зависимостей: комментарии `/* … */` вырезаются, затем файл режется на блоки `селектор { объявления }`, объявления — по `;`. Цветонесущие свойства: `color`, `background`, `background-color`, `background-image`, `border`, `border-*-color`, `outline`, `box-shadow`, `text-shadow`, `fill`, `stroke`, `caret-color`, `-webkit-text-fill-color`. Литералом считается значение, содержащее `#`, `rgb(`, `rgba(`, `hsl(`, `hsla(` или имя цвета из набора CSS, и при этом не состоящее целиком из `var(…)`, ключевых слов и чисел. Вложенные блоки (`@media`) раскрываются так, что селектор берётся внутренний.

- [ ] **Step 4: Убедиться, что тест проходит**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: Коммит**

```bash
git add src/css-tokens.ts src/css-tokens.test.ts
git commit -m "feat: разбор стилей на объявления с литеральным цветом"
```

---

### Задача 3: Слой токенов

**Files:**
- Modify: `src/styles.css:12-17` (заменить блок `--glass-field-*`)
- Create: `src/styles-tokens.test.ts`

**Interfaces:**
- Produces: переменные §2 гайда — `--bg`, `--bg-raised`, `--bg-sunken`, `--fill`, `--fill-hover`, `--fill-active`, `--fill-selected`, `--ink`, `--ink-2`, `--ink-3`, `--solid`, `--solid-hover`, `--solid-active`, `--solid-ink`, `--line`, `--line-strong`, `--shadow-window`, `--shadow-card`, `--rec`, `--danger`, `--r-window`, `--r-card`, `--r-field`, `--r-tile`, `--r-pill`, `--gap-1`…`--gap-6`, `--ease`, `--fast`, `--base`.

- [ ] **Step 1: Написать падающий тест**

```ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')

const TOKENS = [
  '--bg', '--bg-raised', '--bg-sunken',
  '--fill', '--fill-hover', '--fill-active', '--fill-selected',
  '--ink', '--ink-2', '--ink-3',
  '--solid', '--solid-hover', '--solid-active', '--solid-ink',
  '--line', '--line-strong', '--shadow-window', '--shadow-card',
  '--rec', '--danger',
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

test('the dark media block does not fight a manual light choice', () => {
  const media = block(/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{[\s\S]*?\n\}/)
  assert.match(media, /:root:not\(\[data-theme="light"\]\)/)
})
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `npm test`
Expected: FAIL, в `:root` нет `--bg`

- [ ] **Step 3: Записать три блока токенов в начало `src/styles.css`**

Значения — таблицы §2 гайда, дословно. Старые `--glass-field-bg`, `--glass-field-text`, `--glass-field-shadow` удалить вместе с их комментарием: материал светлого поля заменяется на `--fill`. Их потребители переедут в задачах 5–8; до тех пор сборка не ломается, но поле ввода останется без заливки — это ожидаемо и чинится в задаче 5.

- [ ] **Step 4: Убедиться, что тест проходит**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: Коммит**

```bash
git add src/styles.css src/styles-tokens.test.ts
git commit -m "feat: слой токенов оформления и две темы"
```

---

### Задача 4: Настройка темы

**Files:**
- Modify: `src-tauri/src/settings.rs:101-120` (поле), `src-tauri/src/settings.rs:539+` (значение по умолчанию)
- Modify: `src/api.ts` (поле в `Settings`), `src/settings-sections.ts` (ключ и раздел), `src/Settings.tsx` (раздел Appearance), `src/main.tsx` (загрузка и подписка)
- Test: `src/settings-sections.test.ts`, `src-tauri/src/settings.rs` (модульный тест в файле)

**Interfaces:**
- Consumes: `resolveTheme`, `applyTheme`, `watchSystemTheme`, `THEME_PREFERENCES` из задачи 1.
- Produces: `Settings.theme: ThemePreference`; ключ `'theme'` в `SettingKey`.

- [ ] **Step 1: Написать падающие тесты**

В `src/settings-sections.test.ts` добавить:

```ts
test('theme lives in Appearance', () => {
  assert.equal(sectionOf('theme'), 'appearance')
})
```

В `src-tauri/src/settings.rs` добавить:

```rust
#[test]
fn settings_without_theme_field_read_as_system() {
    let json = r#"{"hotkey":"Super+KeyT"}"#;
    let s: Settings = serde_json::from_str(json).unwrap();
    assert_eq!(s.theme, "system");
}
```

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `npm test` и `cd src-tauri && cargo test settings_without_theme`
Expected: FAIL — `'theme'` не входит в `SettingKey`; поля `theme` нет.

- [ ] **Step 3: Добавить поле и значение по умолчанию**

`pub theme: String` рядом с `language` в `Settings`, значение по умолчанию `"system"`. `#[serde(default)]` на структуре уже стоит, поэтому старые файлы настроек читаются без миграции. В `src/api.ts` — `theme: ThemePreference` с импортом типа из `./theme.ts`. В `settings-sections.ts` ключ `'theme'` добавить в `SettingKey` и первым в `settings` раздела `appearance`.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `npm test` и `cd src-tauri && cargo test settings_without_theme`
Expected: PASS

- [ ] **Step 5: Селектор темы в разделе Appearance**

В `src/Settings.tsx`, в панели `appearance`, над ползунком прозрачности: строка `.row-with-button` с подписью `Theme` и `<select>` по `THEME_PREFERENCES`, подписи `System` / `Light` / `Dark`. `onChange` зовёт `patch({ theme })` и сразу `applyTheme(document.documentElement, theme)`, чтобы окно настроек перекрасилось до сохранения.

- [ ] **Step 6: Применение темы при запуске и подписка на систему**

В `src/main.tsx` до `render`: `getSettings()` → `applyTheme(document.documentElement, s.theme)`; промах игнорировать — без атрибута приложение идёт за системой, то есть деградирует в разумное. Затем `watchSystemTheme(window.matchMedia('(prefers-color-scheme: dark)'), …)` с повтором `applyTheme` по текущему предпочтению — чтобы окно, открытое в момент смены оформления системы, перекрасилось без перезапуска.

- [ ] **Step 7: Проверить руками**

Run: `npm run tauri dev`
Expected: в Appearance три положения; выбор «Dark» при светлой системе красит окна тёмным; «System» возвращает их к системному; переключение темы macOS на лету перекрашивает открытое окно.

- [ ] **Step 8: Коммит**

```bash
git add src-tauri/src/settings.rs src/api.ts src/settings-sections.ts src/settings-sections.test.ts src/Settings.tsx src/main.tsx
git commit -m "feat: настройка темы — как в системе, светлая, тёмная"
```

---

### Задача 5: Общий материал и панель расшифровки

**Files:**
- Modify: `src/styles.css` — `.chassis` (505), кнопки и бейдж (1003–1063), модальный слой (1064–1112), `.overlay` и её содержимое (520–1002)
- Test: `src/styles-tokens.test.ts`

**Interfaces:**
- Consumes: токены задачи 3; `findColorLiterals`, `findDeclarations` из задачи 2.

- [ ] **Step 1: Написать падающий тест-храповик**

```ts
import { findColorLiterals, findDeclarations } from './css-tokens.ts'

// Ещё не переведённые области. Список сужается задачами 6–8 и в задаче 9
// исчезает совсем.
const NOT_YET = [
  '.main-window', '.mw-', '.history', '.menu', '.recent',
  '.settings', '.setup', '.model', '.nav-', '.check-row', '.role-card',
  '.slider', '.download', '.dictionary', '.ai-host', '.hint', '.err', '.ok',
]

test('the chassis, the buttons and the panel carry no literal colours', () => {
  assert.deepEqual(findColorLiterals(css, { ignore: [':root', ...NOT_YET] }), [])
})

test('the chassis paints its own background — the window is transparent', () => {
  const chassis = css.match(/\.chassis\s*\{[^}]*\}/)![0]
  assert.match(chassis, /background:\s*var\(--bg\)/)
})

test('no blur anywhere', () => {
  assert.deepEqual(findDeclarations(css, 'backdrop-filter'), [])
})

test('live numbers do not jitter', () => {
  for (const sel of ['.level', '.slider-value', '.nav-download-percent']) {
    const rule = css.match(new RegExp(`\\${sel}\\s*\\{[^}]*\\}`))
    assert.ok(rule, `нет правила ${sel}`)
    assert.match(rule![0], /font-variant-numeric:\s*tabular-nums/, sel)
  }
})
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `npm test`
Expected: FAIL — найдены литералы в `.chassis`, `.chassis button`, `.overlay …`; найден `backdrop-filter`.

- [ ] **Step 3: Перевести общий материал**

`.chassis` — `background: var(--bg)`, `border-radius: var(--r-window)`, `box-shadow: var(--shadow-window)`, рамку снять, `backdrop-filter` удалить. `.chassis button` — пилюля `var(--r-pill)`, заливка `var(--fill)`, текст `var(--ink)`, состояния `--fill-hover` / `--fill-active`, переход `background var(--fast) var(--ease)`. `.chassis button.primary` — `var(--solid)` / `var(--solid-ink)` и её состояния. Выключенная — `var(--fill)` и `var(--ink-3)`. `.shortcut-badge` — без подложки, `var(--ink-3)`; на `.primary` — `var(--solid-ink)` с `opacity: .5`. Модальный слой — подложка `rgba(0,0,0,.35)` светлой темой и `rgba(0,0,0,.55)` тёмной через собственный токен `--scrim`, карточка `var(--bg-raised)`.

- [ ] **Step 4: Закрепить шкалу кегля**

Таблица §3 гайда применяется к общему материалу: `body` — 13px/1.45 и `var(--ink)`; `.chassis button` — 13px; `.shortcut-badge` и подписи — 11px `var(--ink-3)`; второй план — 12px `var(--ink-2)`. Числа, которые меняются на глазах (дорожка уровня, проценты загрузки, длительность), получают `font-variant-numeric: tabular-nums`, иначе строка дёргается на каждом кадре.

- [ ] **Step 5: Перевести панель**

`.transcript-field` — `var(--fill)`, `var(--r-card)`. `.lang-force` и `.lang-chip` — пилюли `var(--fill)`, системное оформление `select` снять. `.level` и `.levels-row` — дорожка `var(--fill)`, заполнение `var(--ink)`; цветовой градации громкости не оставлять. Бейдж ON AIR — заливка `var(--rec)`, текст белый. `.overlay-close` и `.overlay-settings` — круглые кнопки на `var(--fill)`. `.source-app-name` — `var(--ink-2)`.

- [ ] **Step 6: Убедиться, что тест проходит**

Run: `npm test`
Expected: PASS

- [ ] **Step 7: Проверить руками в обеих темах**

Run: `npm run tauri dev`
Expected: панель — плотная пластина без просвечивания в обеих темах; главная кнопка одна и сплошная; синего нет.

- [ ] **Step 8: Коммит**

```bash
git add src/styles.css src/styles-tokens.test.ts
git commit -m "refactor: корпус, кнопки и панель расшифровки на токенах"
```

---

### Задача 6: Главное окно

**Files:**
- Modify: `src/styles.css:1113-1955` (главное окно, история, столбец меню, недавние действия, строки с иконками, переходы)
- Modify: `src/action-icons.tsx` (толщина штриха), `docs/frontend-style-guide.md` (§7)
- Test: `src/styles-tokens.test.ts`

- [ ] **Step 1: Сузить храповик**

Убрать из `NOT_YET` записи `'.main-window'`, `'.mw-'`, `'.history'`, `'.menu'`, `'.recent'`.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `npm test`
Expected: FAIL — литералы в правилах главного окна.

- [ ] **Step 3: Перевести главное окно**

Строка меню — `padding: 8px 9px`, `var(--r-field)`, наведение `var(--fill-hover)`, выбранная `var(--fill-selected)`; разделители между строками убрать. Плитка иконки 26×26 — `var(--fill)`, `var(--r-tile)`. Хоткей и стрелка `›` — `var(--ink-3)`. Шапка и подвал — разделитель `1px solid var(--line)`, подпись подвала `var(--ink-3)`. История — карточки `var(--bg-raised)` с рамкой `var(--line)` и `var(--r-card)`. Переходы меню оставить как есть по времени, но вынести длительность в `var(--base)` и функцию в `var(--ease)`.

- [ ] **Step 4: Толщина штриха иконок**

В `src/action-icons.tsx` оставить `strokeWidth={1.7}` — значение выбрано в коде осознанно и визуально верно для 1em. В гайде §7 заменить «1.5px» на «1.7px», чтобы источник правды не расходился с кодом. Это решение исполнителя, не пользователя.

- [ ] **Step 5: Убедиться, что тест проходит**

Run: `npm test`
Expected: PASS

- [ ] **Step 6: Коммит**

```bash
git add src/styles.css src/action-icons.tsx src/styles-tokens.test.ts docs/frontend-style-guide.md
git commit -m "refactor: главное окно на токенах"
```

---

### Задача 7: Настройки и окно Setup

**Files:**
- Modify: `src/styles.css:1-500` (раскладка настроек, окно Setup, менеджер моделей)
- Test: `src/styles-tokens.test.ts`

- [ ] **Step 1: Сузить храповик до пустого списка**

`NOT_YET` становится `[]`; в `ignore` остаётся только `':root'`.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `npm test`
Expected: FAIL — литералы в правилах настроек, Setup и менеджера моделей.

- [ ] **Step 3: Перевести настройки**

`.settings-nav` — `var(--bg-sunken)`, граница `1px solid var(--line)`. Пункт — `var(--r-field)`, цвет `var(--ink-2)`; активный — `var(--bg-raised)`, `var(--ink)`, насыщенность 550, `box-shadow: var(--shadow-card)`. `.settings-body` — `var(--bg)`. Поля ввода и селекторы — `var(--fill)`, `var(--r-field)`, фокус внутренней тенью `var(--line-strong)`, без цветного кольца. `.model-row` и `.role-card` — карточки по §5. Ползунки — дорожка `var(--fill)`, бегунок `var(--ink)`.

- [ ] **Step 4: Перевести окно Setup**

Строка чек-листа — разделитель `var(--line)`, знак `var(--ink-2)`. Цветовую разметку состояний здесь **не** вводить: ею занимается задача 8.

- [ ] **Step 5: Убедиться, что тест проходит**

Run: `npm test`
Expected: PASS — литералов в `styles.css` не осталось нигде, кроме `:root`.

- [ ] **Step 6: Коммит**

```bash
git add src/styles.css src/styles-tokens.test.ts
git commit -m "refactor: настройки и окно Setup на токенах"
```

---

### Задача 8: Цвет и смысл

**Files:**
- Modify: `src/styles.css` (`.ok`, `.err`, `.hint`, `.setup-row.ok`, `.setup-row.fail`, `.model-badge`)
- Modify: `src/Settings.tsx`, `src/SetupWindow.tsx` (подписи и знаки состояний)
- Test: `src/styles-tokens.test.ts`

- [ ] **Step 1: Написать падающий тест**

```ts
test('only two colour tokens are ever used', () => {
  const used = [...css.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((m) => m[1])
  const colourish = used.filter((v) => /^--(rec|danger|green|yellow|warn|success|blue|accent)/.test(v))
  assert.deepEqual([...new Set(colourish)].sort(), ['--danger', '--rec'])
})

test('no green and no yellow survive in the token blocks', () => {
  const roots = css.match(/:root[^{]*\{[^}]*\}/g)!.join('\n')
  assert.doesNotMatch(roots, /#30d158|#ffd60a|#ffb454|#0a84ff/i)
})
```

- [ ] **Step 2: Убедиться, что тест падает**

Run: `npm test`
Expected: FAIL — в стилях остались зелёный и жёлтый.

- [ ] **Step 3: Снять цветовое кодирование успеха и предупреждения**

`.setup-row.ok .setup-mark` и `.ok` — `var(--ink-2)`, знак «✓». `.setup-row.fail .setup-mark` и `.err` — `var(--danger)`, знак «!». `.hint` — `var(--ink-3)`. Жёлтые предупреждения перевести на `var(--ink-2)` со знаком «!» перед текстом; где знака не было, добавить, иначе предупреждение станет неотличимо от описания. `.model-badge` — чип `var(--fill)` / `var(--ink-2)`; состояние «скачана» говорится словом в чипе, а не цветом.

- [ ] **Step 4: Кнопка «отбросить» остаётся обычной**

Проверить, что необратимые действия в меню и в панели используют обычную кнопку, а `var(--danger)` появляется только в тексте подтверждения в модальном окне.

- [ ] **Step 5: Убедиться, что тест проходит**

Run: `npm test`
Expected: PASS

- [ ] **Step 6: Коммит**

```bash
git add src/styles.css src/Settings.tsx src/SetupWindow.tsx src/styles-tokens.test.ts
git commit -m "refactor: состояния словом и знаком, цвет только у записи и опасного"
```

---

### Задача 9: Сборка и проверка целиком

**Files:**
- Test: `src/styles-tokens.test.ts`

- [ ] **Step 1: Закрепить запрет литералов навсегда**

Убедиться, что в тесте не осталось `NOT_YET` и исключений, кроме `':root'`, и добавить к файлу комментарий: список исключений пуст и пополняться не должен.

- [ ] **Step 2: Прогнать всё**

Run: `npm test && npm run build && cd src-tauri && cargo test`
Expected: PASS везде.

- [ ] **Step 3: Пройти четыре окна в обеих темах**

Run: `npm run tauri dev`
Expected: панель, главное окно, настройки и Setup читаются в светлой и тёмной; синего, зелёного и жёлтого нет; сплошная кнопка в каждом блоке одна; панель не просвечивает.

- [ ] **Step 4: Коммит**

```bash
git add src/styles-tokens.test.ts
git commit -m "test: литеральные цвета в стилях запрещены окончательно"
```
