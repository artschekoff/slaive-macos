// Выбор темы. Предпочтение пользователя кодируется атрибутом data-theme на
// корне: явный выбор ставит его значение, а «система» его снимает. Дальше
// работает стилевой слой: без атрибута он сам идёт за системой через @media
// prefers-color-scheme, с атрибутом — за выбором.

export type ThemePreference = 'system' | 'light' | 'dark'

export const THEME_PREFERENCES: readonly ThemePreference[] = ['system', 'light', 'dark']

/** Событие, которым окно настроек сообщает остальным окнам о смене темы.
 *  Окна приложения создаются один раз и живут до выхода, поэтому прочитать
 *  настройки заново при открытии им неоткуда — только это событие. */
export const THEME_CHANGED_EVENT = 'settings:theme-changed'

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
