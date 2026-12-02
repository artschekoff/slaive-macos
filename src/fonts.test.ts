import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { findAllDeclarations, findBlocks, stripComments } from './css-tokens.ts'

// Node не грузит .tsx, поэтому, как и соседние тесты, проверяем исходник на диске.
// Разбор идёт по блокам и объявлениям, а не подстроками по сырому тексту: слово
// из комментария («monospace», «@font-face») раньше роняло тест (4 !== 3).
const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')
const code = stripComments(css)
const faces = findBlocks(css).filter((b) => b.selector === '@font-face')

test('шрифт лежит файлами, а не тянется из сети', () => {
  assert.equal(/@import|fonts\.googleapis|fonts\.gstatic|https?:\/\//.test(code), false)
  // Три @font-face — три набора символов (cyrillic, latin-ext, latin) вариативного
  // Inter; один файл на набор закрывает веса 400–600.
  assert.equal(faces.length, 3)
  const files = faces.flatMap((f) => [...f.body.matchAll(/url\("\.\/fonts\/([^"]+\.woff2)"\)/g)].map((m) => m[1]))
  assert.equal(files.length, 3)
  for (const f of files) assert.ok(existsSync(new URL(`./fonts/${f}`, import.meta.url)), f)
  assert.ok(existsSync(new URL('./fonts/LICENSE', import.meta.url)))
})

// Без swap браузер прячет текст, пока файл не догрузился: окно открывается
// пустым. Требование задачи про шрифты, раньше ничем не держалось.
test('каждый @font-face просит font-display: swap', () => {
  assert.ok(faces.length > 0, 'ни одного @font-face: тест слеп')
  for (const f of faces) assert.match(f.body, /font-display:\s*swap\s*;/, f.body.slice(0, 80))
})

test('у Inter есть системный запасной — если файл не подхватился, интерфейс остаётся читаемым', () => {
  const ui = findAllDeclarations(css).filter((d) => d.prop === '--font-ui')
  assert.equal(ui.length, 1, `--font-ui объявлен ${ui.length} раз`)
  const stack = ui[0].value
  assert.match(stack, /^"Inter"/)
  assert.match(stack, /-apple-system|BlinkMacSystemFont/)
  assert.match(stack, /sans-serif\s*$/)
})

test('шрифт интерфейса берётся из --font-ui', () => {
  const body = findAllDeclarations(css).filter((d) => d.selector === 'body' && d.prop === 'font-family')
  assert.equal(body.length, 1, 'у body нет font-family')
  assert.equal(body[0].value, 'var(--font-ui)')
})

test('моноширинного в интерфейсе не осталось', () => {
  const bad = findAllDeclarations(css).filter((d) =>
    /font|family/.test(d.prop) && /ui-monospace|SFMono-Regular|Menlo|monospace/.test(d.value),
  )
  assert.deepEqual(bad, [])
})
