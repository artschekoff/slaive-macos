import type { ReactNode } from 'react'

// Состояние словом и знаком, не цветом (§8 гайда): успех и предупреждение
// нейтральные (--ink-2), цвет есть только у ошибки (--danger), и тот — текстом.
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

// Круглая метка строки проверки (Setup): тот же знак и слово, что у Ok и Err,
// плюс «—» у необязательного пункта, которому нечего сообщить. Слово — у
// читалки (aria-label): рядом с меткой его не печатают, строка и так названа.
// Класс ok/err ставит компонент, а не окно — по той же причине, что у Ok/Err.
const MARK_SIGN = { ok: '✓', err: '✕', none: '—' } as const
const MARK_WORD = { ok: 'Done', err: 'Needs attention', none: 'Optional' } as const

export function Mark({ state }: { state: keyof typeof MARK_SIGN }) {
  return (
    <span
      className={state === 'none' ? 'mark' : `mark ${state}`}
      role="img"
      aria-label={MARK_WORD[state]}
    >
      {MARK_SIGN[state]}
    </span>
  )
}
