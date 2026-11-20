import React from 'react'
import ReactDOM from 'react-dom/client'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { Settings } from './Settings'
import { Overlay } from './Overlay'
import { MainWindow } from './MainWindow'
import { SetupWindow } from './SetupWindow'
import { getSettings } from './api'
import { applyTheme, watchSystemTheme, type ThemePreference } from './theme'
import './styles.css'

const label = getCurrentWebviewWindow().label

function routeByLabel() {
  if (label === 'settings') return <Settings />
  if (label === 'main') return <MainWindow />
  if (label === 'setup') return <SetupWindow />
  return <Overlay />
}

function render() {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>{routeByLabel()}</React.StrictMode>
  )
}

// Тему ставим до первого рендера, чтобы окно не мигнуло чужой. Промах чтения
// настроек глотаем: без атрибута CSS сам идёт за системой, и это разумная
// деградация, а не пустой экран.
let preference: ThemePreference = 'system'
getSettings()
  .then((s) => {
    preference = s.theme
  })
  .catch(() => {})
  .finally(() => {
    applyTheme(document.documentElement, preference)
    // Отписка не нужна: окно живёт, пока живёт этот модуль. Подписка нужна,
    // чтобы смена темы macOS перекрасила уже открытое окно. Предпочтение
    // берём из атрибута, а не из замыкания: окно настроек меняет тему на
    // лету, и устаревшее значение затёрло бы свежий выбор.
    watchSystemTheme(window.matchMedia('(prefers-color-scheme: dark)'), () =>
      applyTheme(
        document.documentElement,
        (document.documentElement.getAttribute('data-theme') as ThemePreference | null) ?? 'system',
      ),
    )
    render()
  })
