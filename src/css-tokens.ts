// Измерительный прибор для перевода стилей на токены: находит в CSS
// объявления, где цвет записан литералом, а не через var(--…). Тесты
// конкретных частей src/styles.css опираются на него и требуют пустого
// результата, поэтому ложное «чисто» здесь опаснее ложной тревоги: литерал
// тихо переживёт всю миграцию, а обе темы разъедутся.

// ponytail: разбор строковый, а не по грамматике CSS — хватает того, что
// реально есть в styles.css (комментарии, @media, @keyframes, составные
// селекторы); усложнять (PostCSS/css-tree), если появится CSS-nesting с &,
// @layer-вложенность или цвета, которые нужно искать внутри url().

export type Declaration = { selector: string; prop: string; value: string }

// Свойства, чьё значение может нести цвет. Кастомные свойства (--x) тоже
// проверяются: на компонентном селекторе литерал в --x — тот же
// незаконвертированный цвет. Блоки токенов (:root, [data-theme]), где цвета
// объявляются литералами по замыслу, вызывающий исключает через ignore.
const COLOR_PROPS = new RegExp(
  '^(?:--[\\w-]+|color|background|background-color|background-image' +
    '|border(?:-(?:top|right|bottom|left))?(?:-color)?' +
    '|outline|outline-color|box-shadow|text-shadow|filter' +
    '|fill|stroke|caret-color|accent-color|text-decoration-color' +
    '|-webkit-text-fill-color)$',
)

const FUNCTIONAL = /(?:#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\()/i

// transparent и currentColor не зависят от темы, поэтому не литералы.
const NAMED_COLORS = new Set(
  (
    'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue ' +
    'blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk ' +
    'crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki ' +
    'darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen ' +
    'darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue ' +
    'dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite ' +
    'gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki ' +
    'lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan ' +
    'lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen ' +
    'lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen ' +
    'linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple ' +
    'mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred ' +
    'midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab ' +
    'orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip ' +
    'peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue ' +
    'saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue ' +
    'slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet ' +
    'wheat white whitesmoke yellow yellowgreen'
  ).split(' '),
)

/** Вырезает вызовы fn(...) вместе с вложенными скобками. */
function stripCalls(value: string, fn: RegExp): string {
  let out = ''
  let i = 0
  while (i < value.length) {
    const m = fn.exec(value.slice(i))
    if (!m) return out + value.slice(i)
    out += value.slice(i, i + m.index)
    let j = i + m.index + m[0].length
    for (let depth = 1; j < value.length && depth > 0; j++) {
      if (value[j] === '(') depth++
      else if (value[j] === ')') depth--
    }
    i = j
  }
  return out
}

/** Содержимое скобок, открытых в позиции open (сам символ '(' там). */
function callBody(value: string, open: number): string {
  let depth = 0
  for (let j = open; j < value.length; j++) {
    if (value[j] === '(') depth++
    else if (value[j] === ')' && --depth === 0) return value.slice(open + 1, j)
  }
  return value.slice(open + 1)
}

/** Запасные значения всех var(--x, fallback) — текст после первой верхней запятой. */
function varFallbacks(value: string): string[] {
  const out: string[] = []
  for (const m of value.matchAll(/\bvar\(/gi)) {
    const body = callBody(value, m.index + m[0].length - 1)
    let depth = 0
    for (let i = 0; i < body.length; i++) {
      if (body[i] === '(') depth++
      else if (body[i] === ')') depth--
      else if (body[i] === ',' && depth === 0) {
        out.push(body.slice(i + 1))
        break
      }
    }
  }
  return out
}

function isColorLiteral(value: string): boolean {
  // var(--red) и url(…red…) цвета не несут, но запасное значение в
  // var(--x, red) — литерал, и проверяется тем же правилом, рекурсивно
  // (внутри запасного может быть свой var(…, …)).
  if (varFallbacks(value).some(isColorLiteral)) return true
  const bare = stripCalls(stripCalls(value, /\burl\(/i), /\bvar\(/i)
  if (FUNCTIONAL.test(bare)) return true
  const words = bare.match(/(?<![\w-])[a-z]+(?![\w-])/gi) ?? []
  return words.some((w) => NAMED_COLORS.has(w.toLowerCase()))
}

/** Все объявления файла вместе с ближайшим внешним селектором. */
function parse(css: string): Declaration[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const out: Declaration[] = []
  const stack: string[] = [] // селекторы открытых блоков; @-правила тоже, как есть
  let buf = ''
  let paren = 0
  let quote = ''

  const flush = () => {
    const text = buf.trim()
    buf = ''
    const colon = text.indexOf(':')
    if (!text || colon < 0) return
    // Ближайший не-@ селектор: объявления @media-а лежат в его правилах.
    const selector = [...stack].reverse().find((s) => !s.startsWith('@'))
    if (selector === undefined) return
    out.push({
      selector,
      prop: text.slice(0, colon).trim().toLowerCase(),
      value: text.slice(colon + 1).trim(),
    })
  }

  for (const ch of src) {
    if (quote) {
      buf += ch
      if (ch === quote) quote = ''
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
      buf += ch
    } else if (ch === '(') {
      paren++
      buf += ch
    } else if (ch === ')') {
      paren = Math.max(0, paren - 1)
      buf += ch
    } else if (paren > 0) {
      buf += ch
    } else if (ch === '{') {
      stack.push(buf.trim().replace(/\s+/g, ' '))
      buf = ''
    } else if (ch === ';') {
      flush()
    } else if (ch === '}') {
      flush()
      stack.pop()
    } else {
      buf += ch
    }
  }
  return out
}

/** Все объявления файла: селектор, свойство, значение. */
export function findAllDeclarations(css: string): Declaration[] {
  return parse(css)
}

export function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '')
}

export type Block = {
  /** Селектор как есть, пробелы схлопнуты; у @media — всё условие. */
  selector: string
  /** Селекторы открытых снаружи блоков, от внешнего к внутреннему. */
  parents: string[]
  /** Тело между скобками, вложенные блоки внутри остаются. */
  body: string
  /** Позиция открывающей скобки в тексте без комментариев — для порядка блоков. */
  start: number
}

/**
 * Все блоки файла, включая вложенные. Комментарии вырезаются до разбора, так
 * что слово селектора в комментарии блоком не считается — подстрока по сырому
 * тексту тут ошибалась (indexOf находил упоминание в прозе раньше правила).
 */
export function findBlocks(css: string): Block[] {
  const src = stripComments(css)
  const out: Block[] = []
  const open: { selector: string; start: number }[] = []
  let head = 0
  let quote = ''
  let paren = 0
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quote) {
      if (ch === quote) quote = ''
    } else if (ch === '"' || ch === "'") quote = ch
    else if (ch === '(') paren++
    else if (ch === ')') paren = Math.max(0, paren - 1)
    else if (paren > 0) continue
    else if (ch === '{') {
      open.push({ selector: src.slice(head, i).trim().replace(/\s+/g, ' '), start: i })
      head = i + 1
    } else if (ch === ';') head = i + 1
    else if (ch === '}') {
      const b = open.pop()
      if (b) {
        out.push({
          selector: b.selector,
          parents: open.map((o) => o.selector),
          body: src.slice(b.start + 1, i),
          start: b.start,
        })
      }
      head = i + 1
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

export function findDeclarations(css: string, prop: string): Declaration[] {
  const wanted = prop.toLowerCase()
  return parse(css).filter((d) => d.prop === wanted)
}

/**
 * Литералы цвета вне исключённых селекторов. `ignore` сверяется с селектором
 * ЦЕЛИКОМ (каждая часть списка через запятую, пробелы схлопнуты), а не подстрокой:
 * `:root[data-theme="dark"] .hint` — правило компонента, а не блок токенов, и
 * подстрока `:root` его раньше пропускала.
 */
export function findColorLiterals(
  css: string,
  opts: { ignore?: readonly string[] } = {},
): Declaration[] {
  const ignore = new Set((opts.ignore ?? []).map((s) => s.trim().replace(/\s+/g, ' ')))
  const ignored = (selector: string) =>
    selector.split(',').every((part) => ignore.has(part.trim().replace(/\s+/g, ' ')))
  return parse(css).filter(
    (d) => COLOR_PROPS.test(d.prop) && isColorLiteral(d.value) && !ignored(d.selector),
  )
}
