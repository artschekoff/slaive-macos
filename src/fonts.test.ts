import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

// Node не грузит .tsx, поэтому, как и соседние тесты, проверяем исходник на диске.
const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8')

test('шрифт лежит файлами, а не тянется из сети', () => {
  assert.equal(/@import\s+url|fonts\.googleapis|fonts\.gstatic|https?:\/\//.test(css), false)
  // Три @font-face — три набора символов (cyrillic, latin-ext, latin) вариативного
  // Inter; один файл на набор закрывает веса 400–600.
  assert.equal((css.match(/@font-face/g) ?? []).length, 3)
  const files = [...css.matchAll(/url\("\.\/fonts\/([^"]+\.woff2)"\)/g)].map((m) => m[1])
  assert.equal(files.length, 3)
  for (const f of files) assert.ok(existsSync(new URL(`./fonts/${f}`, import.meta.url)), f)
  assert.ok(existsSync(new URL('./fonts/LICENSE', import.meta.url)))
})

test('у Inter есть системный запасной — если файл не подхватился, интерфейс остаётся читаемым', () => {
  const stack = css.match(/--font-ui:\s*([^;]+);/)![1]
  assert.match(stack, /^"Inter"/)
  assert.match(stack, /-apple-system|BlinkMacSystemFont/)
  assert.match(stack, /sans-serif\s*$/)
})

test('шрифт интерфейса берётся из --font-ui', () => {
  assert.match(css, /body\s*\{[^}]*font-family:\s*var\(--font-ui\)/)
})

test('моноширинного в интерфейсе не осталось', () => {
  assert.equal(/ui-monospace|SFMono-Regular|Menlo|monospace/.test(css), false)
})
