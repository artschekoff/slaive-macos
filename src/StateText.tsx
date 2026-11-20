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
