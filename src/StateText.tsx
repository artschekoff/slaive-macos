import type { ReactNode } from 'react'

// Состояние словом и знаком, не цветом (Stylebook §8): цвет только подкрепляет —
// успех --ok-text, предупреждение --warn-text, ошибка --rec-text, и везде текстом,
// не заливкой.
// Знак ставит компонент, а не разметка на месте: иначе очередная строка
// статуса без знака стала бы неотличимой от обычной подсказки. Класс
// (.ok/.err/.warn) задаёт только цвет и кегль, смысл несёт знак. Знаки у трёх
// состояний разные (✓ / ! / ✕): ошибка и предупреждение не должны сливаться,
// когда цвета не видно.
export function Ok({ children }: { children: ReactNode }) {
  return <span className="ok">✓ {children}</span>
}

export function Warn({ children }: { children: ReactNode }) {
  return <span className="warn">! {children}</span>
}

export function Err({ children }: { children: ReactNode }) {
  return <span className="err">✕ {children}</span>
}

// Круглая метка строки проверки (Setup): тот же знак, что у Ok и Err, плюс «—»
// у необязательного пункта. Слово исхода печатает MarkWord рядом с названием
// строки: знак и слово обязаны быть на экране оба, а не слово только в
// aria-label. Метка для читалки скрыта — слово читается само.
// Класс ok/err ставит компонент, а не окно — по той же причине, что у Ok/Err.
const MARK_SIGN = { ok: '✓', err: '✕', none: '—' } as const
const MARK_WORD = { ok: 'Done', err: 'Needs attention', none: 'Optional' } as const

export function Mark({ state }: { state: keyof typeof MARK_SIGN }) {
  return (
    <span className={state === 'none' ? 'mark' : `mark ${state}`} aria-hidden="true">
      {MARK_SIGN[state]}
    </span>
  )
}

export function MarkWord({ state }: { state: keyof typeof MARK_SIGN }) {
  return <span className="setup-state">{MARK_WORD[state]}</span>
}
