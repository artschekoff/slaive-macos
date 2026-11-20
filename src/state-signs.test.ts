import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8')
const settings = read('./Settings.tsx')
const setup = read('./SetupWindow.tsx')
const stateText = read('./StateText.tsx')
const history = read('./HistoryView.tsx')

// §8 гайда: цветом состояние не отмечается — оно говорится словом и знаком.
// Класс .ok/.err/.warn поэтому не пишется в разметке напрямую: только через
// компоненты состояния, которые сами ставят знак перед текстом.
test('Settings: state text goes through the sign components, never a bare class', () => {
  const bare = settings.match(/className=(?:"|\{`)[^"`]*\b(?:ok|err|warn)\b/g) ?? []
  assert.deepEqual(bare, [])
})

test('Settings: the sign components print ✓ and !', () => {
  assert.match(stateText, /function Ok\([^)]*\)[\s\S]{0,200}✓/)
  assert.match(stateText, /function Err\([^)]*\)[\s\S]{0,200}!/)
  assert.match(stateText, /function Warn\([^)]*\)[\s\S]{0,200}!/)
})

test('Settings: every success line is an <Ok>, every failure an <Err>', () => {
  assert.match(settings, /<Ok>Key saved<\/Ok>/)
  assert.match(settings, /<Ok>Saved<\/Ok>/)
  assert.match(settings, /<Ok>\{aiTestResult\}<\/Ok>/)
  assert.match(settings, /<Err>\{aiTestError\}<\/Err>/)
  assert.match(settings, /<Err>\{saveError\}<\/Err>/)
})

test('Settings: a missing microphone is a warning, not an error', () => {
  assert.match(settings, /<Warn>\s*"\{savedDeviceMissing\}"/)
})

test('Setup: each row mark has a text alternative and failure is "!"', () => {
  assert.doesNotMatch(setup, /setup-mark" aria-hidden/)
  assert.match(setup, /aria-label=\{/)
  assert.match(setup, /c\.ok \? '✓' : c\.required \? '!' : '—'/)
  assert.doesNotMatch(setup, /✕/)
})

test('History: the clear-all confirmation is the danger text', () => {
  assert.match(history, /className="modal-text modal-text-danger"/)
})
