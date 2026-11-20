import React from 'react'
import ReactDOM from 'react-dom/client'
import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { Settings } from './Settings'
import { Overlay } from './Overlay'
import { MainWindow } from './MainWindow'
import { SetupWindow } from './SetupWindow'
import { getSettings } from './api'
import { listen } from '@tauri-apps/api/event'
import { applyTheme, THEME_PREFERENCES, THEME_CHANGED_EVENT, type ThemePreference } from './theme'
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
    // Рукой отредактированное «purple» дало бы data-theme без блока токенов
    // и выбор молча не сработал бы; неизвестное значение читаем как «system».
    if (THEME_PREFERENCES.includes(s.theme)) preference = s.theme
  })
  .catch(() => {})
  .finally(() => {
    applyTheme(document.documentElement, preference)
    // Смену системной темы подписки не требует: стилевой слой следит за ней
    // сам через @media. Подписка нужна на выбор из настроек — окна живут, пока
    // живо приложение, и сами настройки больше не прочтут. Отписка не нужна:
    // слушатель живёт столько же, сколько окно.
    listen<ThemePreference>(THEME_CHANGED_EVENT, (e) =>
      applyTheme(document.documentElement, e.payload),
    ).catch(() => {})
    render()
  })
