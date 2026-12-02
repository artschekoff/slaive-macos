// Что делает Escape в панели диктовки. Вынесено из Overlay.tsx, чтобы порядок
// проверок был поведением, которое тест вызывает, а не текстом, который тест
// ищет регулярками: перенос ветки меню ниже «редактор в фокусе» ломает панель
// (первый Escape уйдёт в Vim, а меню останется открытым), и только вызов этой
// функции это видит.

export type EscapeAction =
  | 'close-access-modal'
  | 'close-permission-pane'
  | 'close-menu'
  | 'leave-to-editor'
  | 'hide-panel'

export type EscapeState = {
  accessModal: boolean
  permissionPane: boolean
  menuOpen: boolean
  editorFocused: boolean
}

/** Порядок несущий: модальные слои, затем меню «⋯», затем редактор, затем панель. */
export function escapeAction(s: EscapeState): EscapeAction {
  // Модальный слой не должен быть ловушкой: Escape закрывает его в первую
  // очередь, даже если фокус остался на редакторе.
  if (s.accessModal) return 'close-access-modal'
  if (s.permissionPane) return 'close-permission-pane'
  // Открытое меню закрывается первым Escape, а не панель целиком — и до
  // проверки редактора: иначе при фокусе в редакторе меню пережило бы Escape.
  if (s.menuOpen) return 'close-menu'
  if (s.editorFocused) return 'leave-to-editor' // редактор/vim разберётся сам
  return 'hide-panel'
}

/** Escape в normal-режиме Vim приходит экшеном (slaiveClose), без остальных слоёв. */
export function vimCloseAction(menuOpen: boolean): 'close-menu' | 'hide-panel' {
  return menuOpen ? 'close-menu' : 'hide-panel'
}
