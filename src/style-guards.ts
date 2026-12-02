// Сторожа стилей как чистые функции от текста CSS. Тесты вызывают их и на
// настоящем styles.css (ответ — пусто), и на нём же с подложенным нарушением
// (ответ — не пусто): сторож, который ничего не ловит, иначе остаётся зелёным
// навсегда. Здесь нет assert: функция возвращает список нарушений.

import { findAllDeclarations, findDeclarations, type Declaration } from './css-tokens.ts'

const LIGHT = ':root[data-theme="light"]'
const DARK = ':root[data-theme="dark"]'
const MEDIA_DARK = ':root:not([data-theme="light"])'

/** Блок токенов — ровно эти селекторы целиком. `:root[…] .что-то` уже правило компонента. */
export const TOKEN_BLOCK_SELECTORS = [':root', LIGHT, ':root:not([data-theme])', DARK, MEDIA_DARK]

const norm = (s: string) => s.trim().replace(/\s+/g, ' ')
export const isTokenBlock = (sel: string) =>
  sel.split(',').every((part) => TOKEN_BLOCK_SELECTORS.includes(norm(part)))

// Имя кастомного свойства разбирается без учёта регистра и приводится к
// нижнему: разбор CSS (css-tokens.ts) сам опускает имена свойств, и алиас с
// заглавной буквой иначе не нашёл бы свою же ссылку.
const VAR_REF = /var\(\s*(--[\w-]+)/gi
export const varNames = (value: string): string[] =>
  [...value.matchAll(VAR_REF)].map((m) => m[1].toLowerCase())

/** Токены, объявленные в блоках тем и в обычном :root. */
export function tokenLayerNames(css: string): Set<string> {
  return new Set(
    findAllDeclarations(css)
      .filter((d) => d.prop.startsWith('--') && isTokenBlock(d.selector))
      .map((d) => d.prop),
  )
}

/** Локальные кастомные свойства: объявлены вне блоков токенов, с селекторами-хозяевами. */
export function localProps(css: string): Map<string, string[]> {
  const out = new Map<string, string[]>()
  for (const d of findAllDeclarations(css)) {
    if (!d.prop.startsWith('--') || isTokenBlock(d.selector)) continue
    out.set(d.prop, [...(out.get(d.prop) ?? []), ...d.selector.split(',').map(norm)])
  }
  return out
}

/**
 * Селектор `used` принадлежит хозяину `owner`: это он сам, его потомок
 * (`owner .x`), состояние (`owner:hover`) или псевдоэлемент (`owner::after`).
 * Префикс без границы (`.slider-row` у `.slider`) — другой компонент.
 */
export function selectorOwns(owner: string, used: string): boolean {
  return (
    used === owner ||
    used.startsWith(owner + ' ') ||
    used.startsWith(owner + ':') ||
    used.startsWith(owner + '::')
  )
}

/** Использования локального свойства вне его хозяина и использования необъявленного. */
export function localPropStrays(css: string): string[] {
  const declared = tokenLayerNames(css)
  const local = localProps(css)
  return findAllDeclarations(css)
    .flatMap((d) => varNames(d.value).map((name) => ({ d, name })))
    .filter(({ name }) => !declared.has(name))
    .filter(({ d, name }) => {
      const owners = local.get(name) ?? []
      return !d.selector.split(',').map(norm).every((part) => owners.some((o) => selectorOwns(o, part)))
    })
    .map(({ d, name }) => `${d.selector} → ${name}`)
}

/** Токены, ведущие в `root` через любое число шагов, включая сам `root`. */
export function aliasesOf(css: string, root: string): string[] {
  const defs = findAllDeclarations(css).filter((d) => d.prop.startsWith('--'))
  const names = new Set([root.toLowerCase()])
  for (let grew = true; grew; ) {
    grew = false
    for (const d of defs) {
      if (names.has(d.prop)) continue
      if (varNames(d.value).some((n) => names.has(n))) {
        names.add(d.prop)
        grew = true
      }
    }
  }
  return [...names]
}

export const usesAny = (value: string, names: string[]) =>
  varNames(value).some((n) => names.includes(n))

const FILL_PROPS = ['background', 'background-color', 'background-image']
export const fillDecls = (css: string): Declaration[] =>
  FILL_PROPS.flatMap((p) => findDeclarations(css, p))

// Свойства, которыми цвет ложится на поверхность или обводит её: заливка,
// рамка, контур, внутренняя тень (inset 0 0 0 99px — тот же сплошной фон).
const OUTLINE_OR_BORDER =
  /^(?:outline(?:-color)?|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?)$/
export function paintDecls(css: string): Declaration[] {
  return [
    ...fillDecls(css),
    ...findAllDeclarations(css).filter((d) => OUTLINE_OR_BORDER.test(d.prop)),
    ...findDeclarations(css, 'box-shadow').filter((d) => /\binset\b/.test(d.value)),
  ]
}

/** Красное (--rec, --rec-text и всё, что в них ведёт) в фоне. Красный фон — только у дорожки через currentColor. */
export function redFills(css: string): string[] {
  const red = [...new Set([...aliasesOf(css, '--rec'), ...aliasesOf(css, '--rec-text')])]
  return fillDecls(css)
    .filter((d) => usesAny(d.value, red))
    .map((d) => d.selector)
}

const SWITCH_ON = /(?:\.sw|\.switch|\.toggle)\.on\b|\[type=['"]?checkbox['"]?\]:checked/

/** --accent-2 (и алиасы) красит фон, рамку, контур или inset-тень только у переключателя «включено». */
export function accent2Strays(css: string): string[] {
  const names = aliasesOf(css, '--accent-2')
  return paintDecls(css)
    .filter((d) => usesAny(d.value, names))
    .map((d) => d.selector)
    .filter((s) => !SWITCH_ON.test(s))
}

/** У главной кнопки нет цветной заливки: цвет в фоне `.primary` (и в алиасах) — нарушение. */
export function primaryColouredFills(css: string): string[] {
  const colourful = ['--accent', '--accent-2', '--rec', '--rec-text', '--ok-text', '--warn-text'].flatMap(
    (r) => aliasesOf(css, r),
  )
  return fillDecls(css)
    .filter((d) => /\.primary\b/.test(d.selector))
    .filter((d) => usesAny(d.value, colourful))
    .map((d) => d.selector)
}

const norm2 = (v: string) => v.replace(/\s+/g, ' ').trim()

/**
 * Положительная проверка: главная кнопка — стеклянная, а не просто «не цветная».
 * Тёмная: фон --ctl-hover, граница --ctl-line, подсветка --gloss-edge, линия
 * --rim-hot сверху. Светлая (оба исполнения: ручная и «Системная»): фон --pop,
 * граница --pop-line, линия скрыта. Возвращает описания расхождений.
 */
export function primaryGlassProblems(css: string): string[] {
  const out: string[] = []
  const decls = findAllDeclarations(css)
  const get = (sel: string, prop: string) =>
    decls.filter((d) => norm2(d.selector) === sel && d.prop === prop).map((d) => norm2(d.value))
  const want = (sel: string, prop: string, value: string) => {
    const got = get(sel, prop)
    if (got.length !== 1 || got[0] !== value) out.push(`${sel} { ${prop} } = ${got.join(' | ') || '—'}, нужно ${value}`)
  }
  const dark = '.chassis button.primary, .btn.primary'
  want(dark, 'background', 'linear-gradient(var(--ctl-hover), var(--ctl-hover))')
  want(dark, 'border', '1px solid var(--ctl-line)')
  want(dark, 'box-shadow', 'var(--gloss-edge)')
  want('.chassis button.primary::after, .btn.primary::after', 'background', 'var(--rim-hot)')
  want(
    '.chassis button.primary:not(:disabled):hover, .chassis button.primary:not(:disabled):active, .btn.primary:not(:disabled):hover, .btn.primary:not(:disabled):active',
    'background',
    'linear-gradient(var(--ctl), var(--ctl)), var(--ctl-hover)',
  )
  for (const root of [':root[data-theme="light"]', ':root:not([data-theme])']) {
    const btn = `${root} :is(.chassis button.primary, .btn.primary)`
    want(btn, 'background', 'var(--pop)')
    want(btn, 'border-color', 'var(--pop-line)')
    want(`${btn}::after`, 'display', 'none')
    want(`${btn}:not(:disabled):is(:hover, :active)`, 'background', 'var(--pop)')
  }
  return out
}
