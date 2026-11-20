// Выбор темы — разрешение предпочтения пользователя (явный выбор или «как в
// системе») в реальную тему (светлую или тёмную). Система обслуживается через
// CSS (@media prefers-color-scheme), код пользует resolveTheme. applyTheme
// кодирует выбор атрибутом на корне: явный выбор ставит его значение, а
// «система» его снимает (CSS и так следит через media-query). watchSystemTheme
// подписывает код на смену системного предпочтения и возвращает отписку.

export type ThemePreference = 'system' | 'light' | 'dark'
export type Theme = 'light' | 'dark'

export const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark']

/** Преобразует предпочтение пользователя в реальную тему. Явный выбор
 *  (light/dark) побеждает, система влияет только при 'system'. */
export function resolveTheme(pref: ThemePreference, systemDark: boolean): Theme {
  if (pref === 'system') {
    return systemDark ? 'dark' : 'light'
  }
  return pref
}

/** Применяет выбор к элементу. Явный выбор пишет data-theme атрибут с
 *  значением, а 'system' его снимает: CSS следит через @media
 *  prefers-color-scheme, и наличие атрибута означало бы ручной выбор. */
export function applyTheme(
  root: { setAttribute(n: string, v: string): void; removeAttribute(n: string): void },
  pref: ThemePreference,
): void {
  if (pref === 'system') {
    root.removeAttribute('data-theme')
  } else {
    root.setAttribute('data-theme', pref)
  }
}

/** Подписывает на смену системного предпочтения через media query listener,
 *  возвращает функцию отписки. Нужна отписка, потому что настройки могут
 *  открываться и закрываться много раз: без неё слушатели накапливались бы. */
export function watchSystemTheme(
  mql: { addEventListener(t: 'change', h: () => void): void; removeEventListener(t: 'change', h: () => void): void },
  onChange: () => void,
): () => void {
  mql.addEventListener('change', onChange)
  return () => {
    mql.removeEventListener('change', onChange)
  }
}
