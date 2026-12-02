# Перерисовка интерфейса «Холодная кромка» — план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** перевести все окна Slaive на язык оформления «Холодная кромка» — тёмное стекло со светящейся кромкой и его светлое прочтение, набранное Inter, — и закрепить его Stylebook и тестами.

**Architecture:** цвета, радиусы, тени и движение живут только в блоке токенов в начале `src/styles.css`; компоненты их не знают. Два прочтения — `:root[data-theme="dark"]` и `:root[data-theme="light"]` — объявляют одни и те же имена с разными значениями, поэтому разметка у тем общая. Проверяется парсером CSS: `src/css-tokens.ts` находит объявления, где цвет записан литералом, а не `var()`, и тест падает, если такое появилось вне блока токенов.

**Tech Stack:** React 19 + TypeScript, CSS без препроцессора, Tauri 2, `node --test` поверх `.ts`.

**Spec:** `docs/superpowers/specs/2026-12-01-glass-restyle-design.md`
**Макет (источник всех чисел):** `docs/design/glass-mockup.html`

## Global Constraints

- Ни одна строка интерфейса не переписывается. Перерисовка визуальная: меняются классы, стили и разметка, но не текст надписей.
- Цвета, радиусы, тени и длительности — только переменными из блока токенов. Литералов в правилах вне `:root` быть не должно.
- `backdrop-filter` и `-webkit-backdrop-filter` не применяются нигде.
- Акцентный цвет один. Синий значит «выбрано» или «главное»; красный — только запись; у опасного действия красная подпись, а не заливка.
- Состояние несёт знак и слово, а не только цвет.
- Сеть разрешена только к huggingface.co, поэтому шрифт лежит в репозитории файлами. Ссылок на CDN в коде быть не должно.
- Моноширинного шрифта в интерфейсе не остаётся: бейджи клавиш и режим VIM набираются Inter.
- Панель диктовки не меняет высоту при смене состояния. Главное окно не меняет высоту при смене внутренней панели.
- Команды: `env -u NODE_OPTIONS npm test`, `env -u NODE_OPTIONS npm run build`, `cd src-tauri && cargo test`. Переменная `NODE_OPTIONS` в окружении сломана, без `env -u` node падает с `MODULE_NOT_FOUND`.
- `node --test` не умеет импортировать `.tsx`. Тесты пишутся на CSS-парсере и чистом TypeScript; рендер-тестов React в проекте нет.
- Осознанные упрощения помечаются `// ponytail: <что>, <когда усложнять>`.

## Review Focus

- **Светлая тема, контраст.** Молочное стекло — светлая полупрозрачная поверхность; подписи `--ink-3` и бейджи клавиш на ней рискуют уйти ниже 4.5:1. Проверяется в Задаче 2 расчётом контраста по токенам.
- **Длинная расшифровка в поле фиксированной высоты.** Поле — 74 px; текст на десять строк должен прокручиваться внутри, а не растягивать окно. Проверяется в Задаче 6.
- **Длинные значения в чипах шапки.** Имя приложения-источника и название языка бывают длинными; шапка не должна переноситься на вторую строку и менять высоту окна. Проверяется в Задаче 6.
- **Раздел настроек во время загрузки модели.** Пункт Models разрастается втрое; столбец разделов получает свою прокрутку, окно высоту не меняет. Проверяется в Задаче 8.
- **Шрифт не подхватился.** Если файла нет или он битый, интерфейс обязан остаться читаемым на системном запасном, а не поехать в засечки. Проверяется в Задаче 1.

---

## Структура файлов

| Файл | Ответственность |
|---|---|
| `src/fonts/*.woff2` | начертания Inter, подрезанные до латиницы и кириллицы |
| `src/styles.css` | блок токенов + все правила; единственное место с цветами |
| `src/css-tokens.ts` | парсер CSS: литералы цвета, объявления по свойству |
| `src/styles-tokens.test.ts` | сторожа языка оформления |
| `src/state-signs.test.ts` | сторожа «состояние словом и знаком» |
| `docs/frontend-stylebook.md` | язык оформления; заменяет `frontend-style-guide.md` |
| `src/Overlay.tsx` | панель диктовки |
| `src/MainWindow.tsx` | главное окно |
| `src/Settings.tsx` | настройки |
| `src/SetupWindow.tsx` | первый запуск |
| `src/HistoryView.tsx` | история |

---

## Task 1: Inter файлами

**Files:**
- Create: `src/fonts/inter-400.woff2`, `src/fonts/inter-500.woff2`, `src/fonts/inter-600.woff2`
- Modify: `src/styles.css` (блок `@font-face` и `font-family` в `:root`)
- Test: `src/fonts.test.ts`

**Interfaces:**
- Produces: семейство `Inter` доступно всем правилам; `--font-ui` — переменная с полным стеком.

- [ ] **Step 1: Написать падающий тест**

```ts
// src/fonts.test.ts
test('шрифт лежит файлами, а не тянется из сети', () => {
  const css = readFileSync('src/styles.css', 'utf8')
  assert.equal(/@import\s+url|fonts\.googleapis|fonts\.gstatic|https?:\/\//.test(css), false)
  assert.equal((css.match(/@font-face/g) ?? []).length, 3)
})

test('у Inter есть системный запасной — если файл не подхватился, интерфейс остаётся читаемым', () => {
  const css = readFileSync('src/styles.css', 'utf8')
  const stack = css.match(/--font-ui:\s*([^;]+);/)![1]
  assert.match(stack, /^"Inter"/)
  assert.match(stack, /-apple-system|BlinkMacSystemFont/)
  assert.match(stack, /sans-serif\s*$/)
})

test('моноширинного в интерфейсе не осталось', () => {
  const css = readFileSync('src/styles.css', 'utf8')
  assert.equal(/ui-monospace|SFMono-Regular|Menlo|monospace/.test(css), false)
})
```

- [ ] **Step 2: Запустить, убедиться что падает**

Run: `env -u NODE_OPTIONS node --test src/fonts.test.ts`
Ожидается: FAIL — файла `src/fonts.test.ts` ещё нет либо `--font-ui` не объявлена.

- [ ] **Step 3: Положить файлы шрифта**

Взять Inter (SIL Open Font License) начертаний 400, 500, 600, подрезать до `latin`, `latin-ext`, `cyrillic` и сохранить как `src/fonts/inter-<вес>.woff2`. Лицензию положить рядом — `src/fonts/LICENSE`.

- [ ] **Step 4: Объявить шрифт в `src/styles.css`**

Три блока `@font-face` с `font-display: swap` и относительными путями `./fonts/…`. В блоке токенов объявить `--font-ui: "Inter", -apple-system, BlinkMacSystemFont, sans-serif` и выставить `font-family: var(--font-ui)` на корне. Снять все правила с `ui-monospace`/`Menlo`, включая бейджи клавиш и `.vim-mode`.

- [ ] **Step 5: Прогнать тесты и сборку**

Run: `env -u NODE_OPTIONS npm test && env -u NODE_OPTIONS npm run build`
Ожидается: PASS; в `dist/` лежат три `.woff2`.

- [ ] **Step 6: Коммит**

```bash
git add src/fonts src/styles.css src/fonts.test.ts
git commit -m "feat: Inter файлами, моноширинный убран из интерфейса"
```

---

## Task 2: Слой токенов

**Files:**
- Modify: `src/styles.css` (блок `:root` целиком)
- Test: `src/styles-tokens.test.ts`

**Interfaces:**
- Produces: имена токенов, которыми пользуются все следующие задачи — `--page`, `--surface`, `--surface-2`, `--rim`, `--rim-hot`, `--gloss`, `--gloss-edge`, `--drop`, `--ink`, `--ink-2`, `--ink-3`, `--line`, `--ctl`, `--ctl-line`, `--ctl-hover`, `--accent`, `--accent-2`, `--accent-ink`, `--accent-soft`, `--accent-soft-line`, `--accent-text`, `--rec`, `--rec-soft`, `--rec-line`, `--rec-text`, `--ok-text`, `--warn-text`, `--pop`, `--pop-line`, `--pop-drop`, `--font-ui`.

Значения — из блока `:root` в `docs/design/glass-mockup.html`, скопировать как есть.

- [ ] **Step 1: Написать падающие тесты**

```ts
test('обе темы объявляют один и тот же набор имён', () => {
  const dark = tokenNames(block(css, ':root[data-theme="dark"]'))
  const light = tokenNames(block(css, ':root[data-theme="light"]'))
  assert.deepEqual(dark, light)
})

test('движок рисует своё по теме: color-scheme объявлена в обоих блоках', () => {
  assert.match(block(css, ':root[data-theme="dark"]'), /color-scheme:\s*dark/)
  assert.match(block(css, ':root[data-theme="light"]'), /color-scheme:\s*light/)
})

test('системная тема следует за ОС, когда пользователь не выбрал вручную', () => {
  assert.match(css, /@media \(prefers-color-scheme: dark\)[\s\S]*?:root:not\(\[data-theme/)
})
```

- [ ] **Step 2: Запустить, убедиться что падает**

Run: `env -u NODE_OPTIONS node --test src/styles-tokens.test.ts`

- [ ] **Step 3: Заменить блок токенов**

Три блока: `:root[data-theme="dark"]`, `:root[data-theme="light"]` и `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) }`. Тёмные значения объявляются дважды намеренно — иначе ручной выбор «Тёмная» под светлой системой ничего не делает.

- [ ] **Step 4: Померить контраст**

Посчитать WCAG-контраст для пар: `--ink`, `--ink-2`, `--ink-3` на `--surface`; `--accent-ink` на `--accent-2`; `--accent-text` на `--accent-soft`; `--rec-text` на `--rec-soft`. Числа записать в отчёт. Всё, что несёт текст кеглем меньше 14 px, обязано быть ≥ 4.5:1. Что не проходит — чинить назначением роли, а не затемнением токена: роль переезжает на соседний токен, который проходит.

- [ ] **Step 5: Прогнать тесты**

Run: `env -u NODE_OPTIONS npm test`

- [ ] **Step 6: Коммит**

```bash
git add src/styles.css src/styles-tokens.test.ts
git commit -m "feat: слой токенов «Холодной кромки» — тёмное и молочное стекло"
```

---

## Task 3: Сторожа языка

**Files:**
- Modify: `src/styles-tokens.test.ts`, `src/state-signs.test.ts`
- Modify: `src/css-tokens.ts` (только если парсеру не хватает функции)

**Interfaces:**
- Consumes: `findColorLiterals(css, {ignore})`, `findDeclarations(css, prop)` из `src/css-tokens.ts`.

Старые сторожа запрещали ровно то, на чём стоит новый язык. Запрет литералов остаётся, остальные заменяются.

- [ ] **Step 1: Переписать тесты**

Остаются: литеральных цветов вне блока токенов нет; `.ok`/`.warn`/`.err` не пишутся в разметке голыми классами.

Снимаются: запрет полупрозрачных заливок; запрет `opacity` у правила с фоном; потолок насыщенности 0.12.

Добавляются:

```ts
test('backdrop-filter не применяется: стекло нарисованное, не настоящее', () => {
  assert.deepEqual(findDeclarations(css, 'backdrop-filter'), [])
  assert.deepEqual(findDeclarations(css, '-webkit-backdrop-filter'), [])
})

test('сплошная заливка акцентом ровно одна — у главной кнопки её нет', () => {
  // главная кнопка стеклянная; --accent-2 заливает только переключатель «включено»
})

test('опасное действие красит подпись, а не заливку', () => {
  assert.match(rule(css, '.danger'), /color:\s*var\(--rec-text\)/)
  assert.equal(/background/.test(rule(css, '.danger')), false)
})
```

- [ ] **Step 2: Подсунуть сторожам нарушения**

Проверить, что каждый новый тест падает на синтетическом нарушении: добавить `backdrop-filter: blur(10px)` в правило, прогнать, убедиться что падает, убрать.

- [ ] **Step 3: Прогнать тесты**

Run: `env -u NODE_OPTIONS npm test`

- [ ] **Step 4: Коммит**

```bash
git add src/styles-tokens.test.ts src/state-signs.test.ts src/css-tokens.ts
git commit -m "test: сторожа переписаны под новый язык оформления"
```

---

## Task 4: Stylebook

**Files:**
- Create: `docs/frontend-stylebook.md`
- Delete: `docs/frontend-style-guide.md`
- Modify: `CLAUDE.md` (строка со ссылкой на гайд)

Документ пишется по факту кода из задач 1–3, не по намерению. Разделы: принципы; таблица токенов обеих тем; типографика; материал (пластина, кромка, блик, тень) и чем он отличается в светлой; элементы (кнопки, чипы, селекты, переключатели, ползунок, знаки состояний, меню, тост); окна; цвет и смысл; механика тем; чего не делать.

- [ ] **Step 1: Написать документ**
- [ ] **Step 2: Сверить каждое число с `src/styles.css`** — несходство правится в документе, а не в коде
- [ ] **Step 3: Переставить ссылку в `CLAUDE.md`** на `docs/frontend-stylebook.md`
- [ ] **Step 4: Коммит**

```bash
git add docs/frontend-stylebook.md CLAUDE.md && git rm docs/frontend-style-guide.md
git commit -m "docs: Stylebook «Холодной кромки» взамен прежнего гайда"
```

---

## Task 5: Каркас и общие элементы

**Files:**
- Modify: `src/styles.css`

**Interfaces:**
- Produces: классы, которыми пользуются все окна — `.chassis` (пластина: кромка, блик, тень), `.btn`, `.btn.primary` (стеклянная), `.chip`, `.chip.on`, `.sel`, `.sw`, `.slider`, `.pop`, `.toast`, `.mark.ok/.warn/.err`.

- [ ] **Step 1: Собрать пластину**

`.chassis` — радиус, подложка `--rim` толщиной 1.5 px, внутренняя поверхность `--surface`, слой блика `--gloss` с `--gloss-edge`, тень `--drop`. Горячий отрезок кромки сверху и снизу — псевдоэлементами с `--rim-hot`.

- [ ] **Step 2: Главная кнопка**

Стеклянная: `--ctl-hover`, внутренняя подсветка сверху, собственный отрезок кромки псевдоэлементом. В светлой теме кромка не светится — вместо неё белая заливка, чёткая граница и мягкая тень.

- [ ] **Step 3: Остальные элементы** — по макету
- [ ] **Step 4: Прогнать тесты и сборку**
- [ ] **Step 5: Коммит**

---

## Task 6: Панель диктовки

**Files:**
- Modify: `src/Overlay.tsx`, `src/styles.css`
- Test: `src/panel-skeleton.test.ts`

**Interfaces:**
- Consumes: классы из Задачи 5.

Каркас из пяти строк одинаков во всех состояниях: шапка с чипами, строка состояния, дорожка уровня 44 px с кнопкой воспроизведения, поле 74 px, кнопки. Меняется содержимое, не состав.

- [ ] **Step 1: Написать падающие тесты**

```ts
test('поле держит фиксированную высоту: длинный текст прокручивается, а не растит окно', () => {
  const r = rule(css, '.overlay .transcript-field')
  assert.match(r, /height:\s*74px/)
  assert.match(r, /overflow:\s*auto/)
})

test('шапка не переносится: длинное имя источника и длинный язык не растят окно', () => {
  assert.match(rule(css, '.overlay-chrome'), /flex-wrap:\s*nowrap/)
  assert.match(rule(css, '.src-name'), /text-overflow:\s*ellipsis/)
})

test('полоса шлифовки и тост лежат поверх, а не добавляют строку', () => {
  assert.match(rule(css, '.refine-bar'), /position:\s*absolute/)
  assert.match(rule(css, '.overlay-toast'), /position:\s*absolute/)
})

test('бейдж ON AIR снят', () => {
  assert.equal(/onair|ON AIR/.test(readFileSync('src/Overlay.tsx','utf8')), false)
})
```

- [ ] **Step 2: Запустить, убедиться что падает**
- [ ] **Step 3: Перебрать разметку панели**

Чипы языка и перевода — в шапку. Follow, Journal, «переспросить», роль диктора — в меню «⋯». Бейдж ON AIR удалить. Гистограмма остаётся во всех состояниях: в записи живая и красная, в расшифровке приглушённая, в воспроизведении с бегунком и подсветкой сыгранного. Уведомление с Undo — всплывающим.

- [ ] **Step 4: Прогнать тесты и сборку**
- [ ] **Step 5: Коммит**

---

## Task 7: Главное окно

**Files:**
- Modify: `src/MainWindow.tsx`, `src/styles.css`
- Test: `src/panel-skeleton.test.ts` (дополнить)

- [ ] **Step 1: Тест на неизменную высоту**

```ts
test('главное окно не меняет высоту при смене внутренней панели', () => {
  assert.match(rule(css, '.mw-panel-stack'), /height:|min-height:/)
})
```

- [ ] **Step 2: Перебрать разметку**

Формат вставки (Rich / Markdown / Plain) — чипом в шапку рядом с языком. Список действий — строками с разделителями, выбранное подсвечено `--accent-soft`. Наведение не должно снимать выделение с активной строки: правило `:hover` обязано стоять до `.is-selected`, иначе активная строка гаснет под курсором.

- [ ] **Step 3: Прогнать тесты и сборку**
- [ ] **Step 4: Коммит**

---

## Task 8: Настройки и первый запуск

**Files:**
- Modify: `src/Settings.tsx`, `src/SetupWindow.tsx`, `src/styles.css`

- [ ] **Step 1: Тест на прокрутку столбца разделов**

```ts
test('во время загрузки модели разрастается панель, а не окно: у столбца своя прокрутка', () => {
  assert.match(rule(css, '.settings-nav'), /overflow-y:\s*auto/)
})
```

- [ ] **Step 2: Настройки** — столбец разделов, выбранный раздел `--accent-soft`; строки параметров с разделителями; карточки моделей с полосой загрузки
- [ ] **Step 3: Первый запуск** — заголовок, подсказка, проверки знаком и словом, кнопки
- [ ] **Step 4: Прогнать тесты и сборку**
- [ ] **Step 5: Коммит**

---

## Task 9: История

**Files:**
- Modify: `src/HistoryView.tsx`, `src/styles.css`

В макете этого окна нет — собирается из утверждённых элементов.

- [ ] **Step 1: Перебрать разметку**

Строки списка: время, длительность, начало расшифровки, воспроизведение, удаление. Пустой список — одна строка словами, не пустое окно. Удаление — через подтверждение с красной подписью, не красной заливкой.

- [ ] **Step 2: Прогнать весь набор: тесты, сборку, cargo**

Run: `env -u NODE_OPTIONS npm test && env -u NODE_OPTIONS npm run build && cd src-tauri && cargo test`

- [ ] **Step 3: Коммит**

---

## Самопроверка плана

**Покрытие спецификации.** Материал — Задачи 2 и 5. Две темы — Задача 2. Типографика — Задача 1. Главная кнопка — Задача 5. Цвет и смысл — Задачи 2, 3, 5. Неизменный каркас панели — Задача 6. Что переезжает — Задачи 6 и 7. Замена гайда и сторожей — Задачи 3 и 4. История — Задача 9. Пропусков нет.

**Согласованность имён.** Имена токенов объявлены в Задаче 2 и используются дальше без расхождений; имена классов объявлены в Задаче 5.

**Соразмерность.** План короче спецификации вместе с макетом: числа живут в макете, план указывает на них, а не переписывает.

**Чего план сознательно не решает.** Длительности и кривые переходов; раскладка строки истории; подрезка шрифта. Это решения, которые исполнитель принимает сам.
