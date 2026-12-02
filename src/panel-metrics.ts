// Размеры панели диктовки, посчитанные ИЗ styles.css, а не переписанные в тест
// числами: слагаемые высоты окна и ширины дорожки читаются из правил, поэтому
// правка padding или высоты строки в стилях роняет тест, а не проходит мимо.
// Единственное, чего в CSS нет, — высота текста: она считается из кегля и
// межстрочного (оба читаются из правил), а ширина цифры в `ch` — константа
// CH_PX шрифта Inter 11px.
//
// ponytail: какой дочерний элемент строки самый высокий (чип в шапке, микрофон
// в строке состояния, кнопка в нижней), записано здесь знанием о разметке, а не
// выводом из DOM; пересматривать, если в строку добавят элемент выше этих.

import { findAllDeclarations } from './css-tokens.ts'

/** Ширина «0» в Inter 11px, пикселей: единица `ch` у времени дорожки. */
export const CH_PX = 7

export type Rules = { css: string }

function rule(css: string) {
  const decls = findAllDeclarations(css)
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
  return (selector: string, prop: string): string => {
    const hits = decls.filter(
      (d) => d.prop === prop && d.selector.split(',').map(norm).includes(selector),
    )
    if (hits.length !== 1) throw new Error(`${selector} { ${prop} }: найдено ${hits.length} раз`)
    return hits[0].value
  }
}

/** Значение в пикселях: литерал `7px`, `var(--gap-2)` из :root или `calc` не нужен. */
export function px(css: string, value: string): number {
  const v = value.trim()
  const lit = v.match(/^(-?[\d.]+)(?:px)?$/)
  if (lit) return Number(lit[1])
  const ref = v.match(/^var\((--[\w-]+)\)$/)
  if (ref) return px(css, rule(css)(':root', ref[1]))
  throw new Error(`не пиксели: ${value}`)
}

/** Сокращение padding/margin → [верх, право, низ, лево]. */
export function box(css: string, value: string): [number, number, number, number] {
  const parts = value.trim().split(/\s+(?![^(]*\))/).map((p) => px(css, p))
  const [t, r = t, b = t, l = r] = parts
  return [t, r, b, l]
}

/** Высота строки текста: кегль × межстрочный `body`. */
function lineHeight(css: string, fontSize: string): number {
  const get = rule(css)
  return px(css, fontSize) * Number(get('body', 'line-height'))
}

export function overlayRowHeights(css: string): { rim: number; rows: Record<string, number> } {
  const get = rule(css)
  const vert = (sel: string) => {
    const [t, , b] = box(css, get(sel, 'padding'))
    return t + b
  }
  const rim = 2 * px(css, get('.chassis', '--rimw'))
  const chipBorder = 2 * px(css, get('.chassis button.chip', 'border').split(' ')[0])
  const chip =
    lineHeight(css, get('.chassis button.chip', 'font-size')) +
    vert('.chassis button.chip') +
    chipBorder
  const btnBorder = 2 * px(css, get('.chassis button.btn', 'border').split(' ')[0])
  const btn =
    lineHeight(css, get('.chassis button.btn', 'font-size')) +
    vert('.chassis button.btn') +
    btnBorder
  const fieldBorders =
    px(css, get('.overlay-field', 'border-top').split(' ')[0]) +
    px(css, get('.overlay-field', 'border-bottom').split(' ')[0])
  return {
    rim,
    rows: {
      chrome: vert('.overlay-chrome') + chip,
      status: vert('.overlay-status') + px(css, get('.overlay .mic', 'height')),
      levels: vert('.overlay .levels-row') + px(css, get('.overlay .levels', 'height')),
      field:
        vert('.overlay-field') + fieldBorders + px(css, get('.overlay .transcript-field', 'height')),
      actions: vert('.overlay-actions') + btn,
    },
  }
}

/** Высота окна панели: кромка и пять строк. */
export function overlayHeight(css: string): number {
  const { rim, rows } = overlayRowHeights(css)
  return rim + Object.values(rows).reduce((a, b) => a + b, 0)
}

/** Ширина живой дорожки, пикселей, при ширине окна `windowWidth`. */
export function trackWidth(css: string, windowWidth: number): number {
  const get = rule(css)
  const rim = 2 * px(css, get('.chassis', '--rimw'))
  const [, r, , l] = box(css, get('.overlay .levels-row', 'padding'))
  const play = px(css, get('.overlay .play-transport', 'width'))
  const gap = px(css, get('.overlay .levels-row', 'gap'))
  const timeCh = Number(get('.overlay .levels-time', 'width').match(/^([\d.]+)ch$/)?.[1])
  if (!Number.isFinite(timeCh)) throw new Error('ширина времени дорожки не в ch')
  return windowWidth - rim - r - l - play - 2 * gap - timeCh * CH_PX
}
