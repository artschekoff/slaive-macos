import { useCallback, useEffect, useState } from 'react'
import { listen, emit } from '@tauri-apps/api/event'
import { getVersion } from '@tauri-apps/api/app'
import { ShortcutCapture } from './ShortcutCapture'
import { DictionaryField } from './DictionaryField'
import {
  findShortcutConflict,
  conflictMessage,
  type ShortcutField,
} from './shortcut-conflicts'
import {
  getSettings,
  saveSettings,
  listModels,
  downloadModel,
  downloadVadModel,
  useModel,
  deleteModel,
  listInputDevices,
  validateHotkey,
  listAiProviders,
  setAiKey,
  testAiConnection,
  setWindowOpacity,
  countPromptTokens,
  licenseStatus,
  activateLicense,
  openBuyPage,
  type LicenseStatus,
  type SettingsResponse as S,
  type ModelCatalog,
  type ModelEntry,
  type InputDevices,
  type Progress,
  type PromptBudget,
} from './api'
import { effectiveBaseUrl, isSelectable, emptyProviderConfig, type AiProviderInfo } from './ai'
import type { AppRole, DictorRole } from './dictor-roles'
import type { SmartReplace } from './smart-replace'
import { SECTIONS, FIRST_SECTION, type SectionId } from './settings-sections'
import {
  DEFAULT_TRANSLATE_LANGUAGES,
  parseLanguageList,
  type ActionShortcutKey,
} from './action-tree'
import { formatBytes } from './format'
import { Ok, Warn, Err } from './StateText'
import { Switch, Slider } from './SettingsControls'
import { applyTheme, THEME_PREFERENCES, THEME_CHANGED_EVENT, type ThemePreference } from './theme'
import { reduceDownload, progressLabel, summarize, type Download } from './download-progress'

// Границы ползунков. Второй источник правды рядом с Rust (audio.rs:
// MIN_GAIN/MAX_GAIN, settings.rs: MIN/MAX_VAD_THRESHOLD) — та же цена, что у
// OVERLAY_WIDTH_PX в Overlay.tsx: расхождение не ломает приложение, потому
// что Rust всё равно зажимает значение при применении (settings.json правится
// руками), но держим числа равными явно.
const MIN_GAIN = 0.5
const MAX_GAIN = 10
const MIN_VAD_THRESHOLD = 0.1
const MAX_VAD_THRESHOLD = 0.9
const MIN_WINDOW_OPACITY = 0.5
const MAX_WINDOW_OPACITY = 1

// Подписи строк раздела Shortcuts для действий главного окна — один список,
// а не пять скопированных блоков разметки: добавление действия это строка
// здесь, ключ в SettingKey и поле в Settings (см. action-tree.ts).
const ACTION_SHORTCUT_ROWS: readonly { key: ActionShortcutKey; label: string }[] = [
  { key: 'translateShortcut', label: 'Translate' },
  { key: 'askAiShortcut', label: 'Ask AI' },
  { key: 'generateShortcut', label: 'Generate' },
  { key: 'fixShortcut', label: 'Fix' },
  { key: 'shortenShortcut', label: 'Shorten' },
  { key: 'summarizeShortcut', label: 'Summarize' },
]

const ACTION_MODIFIER_ERROR =
  'An action shortcut needs at least one modifier — a bare key would be swallowed by the Vim ' +
  'editor in the text field. Cmd combinations are the safest.'

// У Follow причина требовать модификатор своя, и она не та же, что у действий
// главного окна: там голая клавиша досталась бы редактору, а здесь наоборот —
// панель ловит Follow на фазе перехвата и гасит событие, поэтому голая клавиша
// была бы У РЕДАКТОРА ОТОБРАНА. Текст ошибки обязан называть настоящую
// причину, иначе он врёт (тот же довод, что у modifierError в ShortcutCapture).
const FOLLOW_MODIFIER_ERROR =
  'Follow needs at least one modifier. The panel catches this combination before the text field ' +
  'does, so a bare key would stop reaching the editor at all.'

const THEME_LABELS: Record<ThemePreference, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
}

export function Settings() {
  const [s, setS] = useState<S | null>(null)
  const [saved, setSaved] = useState(false)
  // Лицензия: null — ещё спрашиваем бэкенд. Черновик ключа — локальный,
  // в settings.json он не попадает (ключ живёт в license.json).
  const [license, setLicense] = useState<LicenseStatus | null>(null)
  const [licenseKeyDraft, setLicenseKeyDraft] = useState('')
  const [licenseError, setLicenseError] = useState('')
  const [saveError, setSaveError] = useState('')

  // Открытый раздел. Первый при открытии окна, а не запомненный (см.
  // settings-sections.ts): переключение мгновенное, без анимаций — это
  // настройки, а не мастер.
  const [section, setSection] = useState<SectionId>(FIRST_SECTION)

  // Версия берётся из собранного приложения, а не вписывается строкой:
  // вписанная разошлась бы с настоящей при первом же выпуске, и подпись
  // в интерфейсе врала бы ровно тогда, когда по ней хотят понять, что
  // именно установлено.
  const [version, setVersion] = useState('')
  useEffect(() => {
    getVersion().then(setVersion).catch(() => setVersion(''))
  }, [])

  // Проверка на столкновение комбинаций. Раньше конфликт проваливался молча:
  // назначил действию комбинацию глобального хоткея — и действие переставало
  // срабатывать, потому что клавишу перехватывает система и до окна событие
  // не доходит. ShortcutCapture при отказе validate показывает текст ошибки и
  // НЕ применяет комбинацию, поэтому достаточно отклонить.
  const conflictCheck = useCallback(
    (field: ShortcutField, also?: (accel: string) => Promise<void>) =>
      async (accel: string) => {
        const takenBy = s ? findShortcutConflict(accel, field, s) : null
        if (takenBy) throw new Error(conflictMessage(accel, takenBy))
        if (also) await also(accel)
      },
    [s]
  )

  // Пик последней записи ДО усиления — ориентир для ползунка ниже: без него
  // выбор значения это подбор вслепую. Приходит начальным значением из
  // get_settings и обновляется событием, пока это окно открыто.
  const [peak, setPeak] = useState<number | null>(null)

  useEffect(() => {
    getSettings().then((fresh) => {
      setS(fresh)
      setPeak(fresh.lastPeak)
    })
    // Статус лицензии — отдельной командой: он живёт в license.json, не в
    // settings.json, и в Settings-объект не подмешивается.
    licenseStatus().then(setLicense, () => {})
    const un = listen<number>('rec:peak', (e) => setPeak(e.payload))
    // Окно Setup (и любой будущий вызов open_settings_section в Rust)
    // открывает настройки сразу на нужном разделе. Неизвестный id молча
    // игнорируем: устаревший отправитель не должен ронять окно.
    const unSection = listen<SectionId>('settings:open-section', (e) => {
      if (SECTIONS.some((sec) => sec.id === e.payload)) setSection(e.payload)
      // Лицензию к этому моменту могли активировать из этого же окна — а
      // вот триал тикает и снаружи; перечитываем статус заодно.
      licenseStatus().then(setLicense, () => {})
    })
    return () => {
      un.then((f) => f())
      unSection.then((f) => f())
    }
  }, [])

  // Активация ключа: успех обновляет статус (бэкенд возвращает свежий),
  // отказ показывает причину под полем, не трогая остальное окно.
  const onActivateLicense = async () => {
    setLicenseError('')
    try {
      const fresh = await activateLicense(licenseKeyDraft.trim())
      setLicense(fresh)
      setLicenseKeyDraft('')
    } catch (e) {
      setLicenseError(String(e))
    }
  }

  // ===== Раздел Models =====
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null)
  // Какая модель качается прямо сейчас. Одна за раз: событие прогресса одно
  // на все загрузки, и второй параллельной шкале взяться неоткуда.
  const [busyId, setBusyId] = useState('')
  // Состояние загрузки целиком (байты, скорость, подпись) живёт в
  // download-progress.ts — здесь только хранится и передаётся в редьюсер.
  // Оно объявлено в КОРНЕВОМ компоненте, а не внутри раздела Models, поэтому
  // переключение раздела его не теряет: BODY — объект уже построенных
  // элементов, меняется только то, какой из них отрисован.
  const [modelDl, setModelDl] = useState<Download | null>(null)
  const [modelError, setModelError] = useState('')

  const refreshCatalog = useCallback(() => {
    listModels()
      .then(setCatalog)
      .catch((e) => setModelError(String(e)))
  }, [])

  useEffect(() => {
    refreshCatalog()
    const un = listen<Progress>('model:progress', (e) =>
      setModelDl((prev) =>
        reduceDownload(prev, { type: 'progress', at: Date.now(), progress: e.payload })
      )
    )
    return () => {
      un.then((f) => f())
    }
  }, [refreshCatalog])

  const [vadDl, setVadDl] = useState<Download | null>(null)
  const [vadBusy, setVadBusy] = useState(false)
  const [vadError, setVadError] = useState('')

  useEffect(() => {
    const un = listen<Progress>('vad:progress', (e) =>
      setVadDl((prev) =>
        reduceDownload(prev, { type: 'progress', at: Date.now(), progress: e.payload })
      )
    )
    return () => {
      un.then((f) => f())
    }
  }, [])

  // ===== Раздел Audio =====
  const [devices, setDevices] = useState<InputDevices>({ devices: [], defaultDevice: null })
  const [deviceError, setDeviceError] = useState('')

  const refreshDevices = useCallback(() => {
    listInputDevices()
      .then(setDevices)
      .catch((e) => setDeviceError(String(e)))
  }, [])

  useEffect(refreshDevices, [refreshDevices])
  // Окно настроек — синглтон (main.rs: hide/show, не пересоздаётся), поэтому
  // монтирование выше отрабатывает один раз за всё время жизни приложения, а
  // список устройств с тех пор не обновляется сам: подключили наушники, пока
  // окно было скрыто или просто не в фокусе — список молчит об этом и
  // продолжает называть прежнее умолчание, хотя macOS уже слушает другое (см.
  // бриф). Оба места, что показывают это окно (open_settings_window,
  // обработчик трея), зовут `w.show()` и `w.set_focus()` подряд — то же
  // сочетание, из которого в MainWindow.tsx уже сделан вывод, что обычное
  // событие фокуса окна покрывает и «окно показали», и «окно снова в фокусе
  // после Alt-Tab», без отдельного слушателя видимости.
  //
  // Выбор пользователя (s.inputDevice) эта функция не трогает вовсе — она
  // обновляет только `devices` (список имён и подпись «System default»), а
  // не поле формы, поэтому несохранённый выбор пережидает любое число
  // повторных enumerate() между ними, включая тот, что случится прямо в
  // момент этого фокуса.
  //
  // Стоимость самого перечисления: `list_input_devices` — это
  // `host.input_devices()` у cpal, то есть опрос CoreAudio без открытия
  // потока (ничего похожего на захват микрофона) — тот же порядок величины,
  // что у одиночного системного вызова, миллисекунды. Событие фокуса на
  // окне настроек происходит не чаще, чем человек реально его открывает или
  // переключается на него, так что частым этот вызов в принципе быть не
  // может — грузить CoreAudio на каждый чих нечем.
  useEffect(() => {
    window.addEventListener('focus', refreshDevices)
    return () => window.removeEventListener('focus', refreshDevices)
  }, [refreshDevices])

  // ===== Раздел AI =====
  const [aiProviders, setAiProviders] = useState<AiProviderInfo[]>([])
  // Черновик ключа — НЕ часть `s`: ключ никогда не приходит с бэкенда (см.
  // aiKeySet — только признак «задан»), поэтому здесь либо пусто (ничего не
  // меняем), либо новое значение, которое уйдёт в Keychain при Save.
  const [aiKeyDraft, setAiKeyDraft] = useState('')
  const [aiTestBusy, setAiTestBusy] = useState(false)
  const [aiTestResult, setAiTestResult] = useState('')
  const [aiTestError, setAiTestError] = useState('')

  useEffect(() => {
    listAiProviders().then(setAiProviders)
  }, [])

  // ===== Счётчик бюджета подсказки whisper =====
  // Считает БЭКЕНД токенизатором выбранной модели (count_prompt_tokens), а не
  // формула по длине здесь: замер на живой модели дал от 1.5 символа на токен
  // (список аббревиатур) до 6.2 (связная английская фраза), и прежняя оценка
  // «длина/3.5» промахивалась вдвое в обе стороны — на кириллице ещё и
  // по-разному на двух сторонах приложения. Второй оценки в проекте больше
  // нет: число приходит оттуда же, откуда придёт настоящая расшифровка.
  const dictionary = s?.dictionary ?? ''
  const settingsLoaded = s !== null
  const [budget, setBudget] = useState<PromptBudget | null>(null)
  const [budgetError, setBudgetError] = useState('')

  useEffect(() => {
    if (!settingsLoaded) return
    let alive = true
    // Пауза перед счётом: поле зеркалит документ на каждый символ (см.
    // DictionaryField), а первый счёт может ещё и загружать модель.
    const timer = setTimeout(() => {
      countPromptTokens(dictionary)
        .then((fresh) => {
          if (!alive) return
          setBudget(fresh)
          setBudgetError('')
        })
        .catch((e) => {
          if (!alive) return
          setBudget(null)
          setBudgetError(String(e))
        })
    }, 400)
    return () => {
      // Гонка ответов: правка словаря отменяет и таймер, и применение уже
      // улетевшего ответа — иначе медленный первый счёт (с загрузкой модели)
      // мог бы приехать поверх более свежего.
      alive = false
      clearTimeout(timer)
    }
  }, [dictionary, settingsLoaded])

  if (!s) return <div className="settings chassis chassis-flush">Loading…</div>

  const patch = (p: Partial<S>) => {
    // Функциональная форма: обработчик записи хоткея держит собственный
    // замкнутый useEffect, и это гарантирует правку поверх свежего
    // состояния, а не устаревшего снимка на момент начала записи.
    setS((prev) => (prev ? { ...prev, ...p } : prev))
    setSaved(false)
  }

  // Правка конфигурации ОДНОГО провайдера в карте — переключение на другого
  // провайдера не трогает эту запись (см. ai.rs / бриф: у каждого своя пара
  // модель+адрес, они не должны затирать друг друга).
  const patchAiProvider = (providerId: string, p: Partial<S['ai']['providers'][string]>) => {
    patch({
      ai: {
        ...s.ai,
        providers: {
          ...s.ai.providers,
          [providerId]: { ...(s.ai.providers[providerId] ?? emptyProviderConfig()), ...p },
        },
      },
    })
  }

  // Правка одной роли в списке — id неизменен, правятся имя/промпт.
  const patchRole = (id: string, p: Partial<DictorRole>) =>
    patch({ dictorRoles: s.dictorRoles.map((r) => (r.id === id ? { ...r, ...p } : r)) })

  const addRole = () =>
    patch({ dictorRoles: [...s.dictorRoles, { id: crypto.randomUUID(), name: '', prompt: '' }] })

  // Удаление активной роли гасит и выбор: указатель на несуществующую роль
  // не должен осесть в settings.json — панель бы его молча игнорировала
  // (см. findRole), но селектор показывал бы пустоту вместо «No role».
  const removeRole = (id: string) =>
    patch({
      dictorRoles: s.dictorRoles.filter((r) => r.id !== id),
      ...(s.dictorRole === id ? { dictorRole: null } : {}),
    })

  // Привязки «приложение → роль» — те же три операции, что у ролей выше.
  const patchAppRole = (id: string, p: Partial<AppRole>) =>
    patch({ appRoles: s.appRoles.map((r) => (r.id === id ? { ...r, ...p } : r)) })

  const addAppRole = () =>
    patch({ appRoles: [...s.appRoles, { id: crypto.randomUUID(), app: '', roleId: '' }] })

  const removeAppRole = (id: string) =>
    patch({ appRoles: s.appRoles.filter((r) => r.id !== id) })

  // Пары Smart Replace — те же три операции, что у ролей выше: список
  // правится по стабильному id, активного элемента у пар нет.
  const patchReplace = (id: string, p: Partial<SmartReplace>) =>
    patch({ smartReplaces: s.smartReplaces.map((r) => (r.id === id ? { ...r, ...p } : r)) })

  const addReplace = () =>
    patch({ smartReplaces: [...s.smartReplaces, { id: crypto.randomUUID(), from: '', to: '' }] })

  const removeReplace = (id: string) =>
    patch({ smartReplaces: s.smartReplaces.filter((r) => r.id !== id) })

  const onSave = async () => {
    setSaveError('')
    try {
      // Ключ уходит в Keychain отдельной командой, ДО settings.json — он не
      // часть Settings и не должен уйти вместе с остальными полями. Пусто —
      // пользователь ничего не менял, прежний ключ (если был) остаётся как есть.
      if (aiKeyDraft.trim()) {
        await setAiKey(s.ai.provider, aiKeyDraft.trim())
        setAiKeyDraft('')
      }
      await saveSettings(s)
      setSaved(true)
      // Признак «ключ сохранён» мог поменяться — перечитываем с бэкенда,
      // а не угадываем на фронте (ключ сюда всё равно никогда не возвращается).
      const fresh = await getSettings()
      setS(fresh)
    } catch (e) {
      // C1.3: раньше отказ уходил в необработанное отклонение промиса — ни
      // сообщения, ни «Сохранено», приложение молча оставалось со старым
      // хоткеем и пользователь не знал почему.
      setSaveError(String(e))
    }
  }

  const onTestAiConnection = async () => {
    setAiTestBusy(true)
    setAiTestResult('')
    setAiTestError('')
    try {
      const result = await testAiConnection()
      setAiTestResult(result)
    } catch (e) {
      setAiTestError(String(e))
    } finally {
      setAiTestBusy(false)
    }
  }

  // Подсказка к ползунку усиления: что пришло с микрофона и во что оно
  // превращается при текущем значении. Верхняя граница усиленного пика —
  // единица: за неё сэмплы не выпускает apply_gain (иначе клиппинг).
  const gainHint =
    peak === null
      ? 'Record once and the peak level of that recording shows up here as a reference.'
      : `Last recording peaked at ${peak.toFixed(3)} → ${Math.min(1, peak * s.micGain).toFixed(
          3
        )} at current gain.`

  // Что реально окажется в подменю Translate при текущем содержимом поля —
  // через ту же функцию, что строит меню, а не через отдельный разбор рядом:
  // иначе подсказка и меню разъехались бы на первом же краевом случае
  // (пустое поле, повторы, лишние запятые).
  const parsedLanguages = parseLanguageList(s.translateLanguages)
  const translateMenuPreview =
    parsedLanguages.length > 0
      ? parsedLanguages.join(', ')
      : `${DEFAULT_TRANSLATE_LANGUAGES} (default)`

  const aiProviderInfo = aiProviders.find((p) => p.id === s.ai.provider)
  const aiConfig = s.ai.providers[s.ai.provider] ?? emptyProviderConfig()
  const aiHost = aiProviderInfo ? effectiveBaseUrl(aiProviderInfo, aiConfig.baseUrl) : ''

  const onDownload = async (id: string) => {
    setBusyId(id)
    setModelError('')
    setModelDl((prev) =>
      reduceDownload(prev, {
        type: 'start',
        label: catalog?.models.find((m) => m.id === id)?.label ?? id,
      })
    )
    try {
      const path = await downloadModel(id)
      // Скачанная модель сразу становится активной — так делал и прежний
      // экран. Бэкенд уже записал путь в settings.json, здесь только
      // подтягиваем его в состояние формы.
      patch({ modelPath: path })
    } catch (e) {
      setModelError(String(e))
    } finally {
      setBusyId('')
      // Гасим индикатор одинаково после успеха и после отказа: событий
      // прогресса больше не будет, и погасить его потом станет некому —
      // полоса осталась бы на экране до перезапуска окна.
      setModelDl((prev) => reduceDownload(prev, { type: 'done' }))
      refreshCatalog()
    }
  }

  const onUseModel = async (entry: ModelEntry) => {
    if (entry.state !== 'downloaded') return
    setModelError('')
    try {
      const path = await useModel(entry.id)
      patch({ modelPath: path })
    } catch (e) {
      setModelError(String(e))
    } finally {
      refreshCatalog()
    }
  }

  const onDeleteModel = async (entry: ModelEntry) => {
    setModelError('')
    try {
      await deleteModel(entry.id)
    } catch (e) {
      setModelError(String(e))
    } finally {
      refreshCatalog()
    }
  }

  const onDownloadVad = async () => {
    setVadBusy(true)
    setVadError('')
    setVadDl((prev) => reduceDownload(prev, { type: 'start', label: catalog?.vad.label ?? 'Silero' }))
    try {
      const path = await downloadVadModel()
      patch({ vadModelPath: path })
    } catch (e) {
      setVadError(String(e))
    } finally {
      setVadBusy(false)
      // Раньше здесь не гасили ничего, и полоса VAD оставалась под строкой
      // Silero навсегда — после удачной загрузки на все 100%, после
      // неудачной на том месте, где оборвалось.
      setVadDl((prev) => reduceDownload(prev, { type: 'done' }))
      refreshCatalog()
    }
  }

  // Полоса прогресса со скоростью — общая для моделей и VAD.
  // I9: без Content-Length полосы нет, но счётчик байт и скорость рядом
  // показывают, что загрузка не зависла.
  const downloadIndicator = (d: Download) => (
    <div className="download-progress">
      {d.total > 0 && <progress value={d.downloaded} max={d.total} />}
      <span className="hint">{progressLabel(d)}</span>
    </div>
  )

  // Сохранённое устройство, которого сейчас нет в системе. Из списка его не
  // выбрасываем — иначе выбор «сбросится сам» и это будет выглядеть багом.
  const savedDeviceMissing =
    s.inputDevice !== null && !devices.devices.includes(s.inputDevice) ? s.inputDevice : null

  const audioSection = (
    <>
      <div className="srow">
        <label className="srow-main">
          <span className="lb">Input device</span>
          <div className="row-with-button">
            <select className="sel"
              value={s.inputDevice ?? ''}
              onChange={(e) => patch({ inputDevice: e.target.value || null })}
            >
              <option value="">
                System default{devices.defaultDevice ? ` — ${devices.defaultDevice}` : ''}
              </option>
              {devices.devices.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
              {savedDeviceMissing && (
                <option value={savedDeviceMissing}>{savedDeviceMissing} — not connected</option>
              )}
            </select>
            <button type="button" className="btn" onClick={refreshDevices}>
              Refresh
            </button>
          </div>
        </label>
        <p className="sub">
          "System default" follows the system: change the input in macOS and Slaive follows along.
          Picking a device by name pins recording to that one — an iPhone shows up here as an
          ordinary microphone once macOS sees it. A device you plug in while this window is open
          appears after Refresh; the choice applies to the next recording, never to one in progress.
        </p>
        {savedDeviceMissing && (
          <Warn>
            "{savedDeviceMissing}" isn't connected right now. Recordings use the system default
            microphone until it comes back.
          </Warn>
        )}
        {deviceError && <Err>{deviceError}</Err>}
      </div>

      <div className="srow">
        <label className="srow-main">
          <span className="lb">Mute system audio while recording</span>
          <Switch
            checked={s.muteSystemAudio}
            onChange={(muteSystemAudio) => patch({ muteSystemAudio })}
          />
        </label>
        <p className="sub">
          A playing video or music would end up in your dictation otherwise. The output is muted
          for exactly the length of the recording and restored right after — only if Slaive muted
          it itself: a volume you muted by hand stays muted. Applies to the next recording.
        </p>
      </div>

      <div className="srow">
        <label className="srow-main">
          <span className="lb">High-pass filter (cut low-frequency rumble)</span>
          <Switch
            checked={s.highPassFilter}
            onChange={(highPassFilter) => patch({ highPassFilter })}
          />
        </label>
        <p className="sub">
          Removes everything below 80 Hz before speech detection and transcription — room rumble,
          fans, desk thumps. Speech lives above that, so it loses nothing. The recording you play
          back stays untouched. Applies to the next recording.
        </p>
      </div>

      <div className="srow">
        <label className="srow-main">
          <span className="lb">Microphone gain</span>
          <Slider
            min={MIN_GAIN}
            max={MAX_GAIN}
            step={0.1}
            value={s.micGain}
            format={(v) => `${v.toFixed(1)}×`}
            onChange={(micGain) => patch({ micGain })}
          />
        </label>
        <p className="sub">
          Multiplies the audio before speech detection and transcription. A quiet microphone hurts
          twice: whisper recognizes worse, and the voice activity detector may not see speech at all
          and cut the whole recording. The level track in the panel keeps showing the raw signal, so
          it still tells a quiet microphone apart from a dead one.
        </p>
        <p className="sub">{gainHint}</p>
      </div>
    </>
  )

  const modelRow = (entry: ModelEntry) => {
    const downloading = busyId === entry.id
    const size = formatBytes(entry.diskBytes ?? entry.sizeBytes)
    return (
      <div
        key={entry.id}
        className={`model-row ${entry.state === 'active' ? 'active' : ''} ${
          entry.state === 'downloaded' ? 'clickable' : ''
        }`}
        // Нажатие на скачанную модель делает её активной — ручного
        // редактирования пути больше нет. Кнопка Use рядом дублирует это
        // намеренно: строку-кнопку не видно, пока по ней не попробуешь нажать.
        onClick={() => onUseModel(entry)}
      >
        <div className="model-main">
          <div className="model-title">
            <span className="model-label">{entry.label}</span>
            {entry.state === 'active' && <span className="model-badge">In use</span>}
            <span className="model-size">{size}</span>
          </div>
          <p className="sub">{entry.note}</p>
          {downloading && modelDl && downloadIndicator(modelDl)}
        </div>
        <div className="model-actions" onClick={(e) => e.stopPropagation()}>
          {entry.state === 'missing' && (
            <button type="button" className="btn" disabled={busyId !== ''} onClick={() => onDownload(entry.id)}>
              {downloading ? 'Downloading…' : 'Download'}
            </button>
          )}
          {entry.state === 'downloaded' && (
            <>
              <button type="button" className="btn" onClick={() => onUseModel(entry)}>
                Use
              </button>
              <button type="button" className="btn" onClick={() => onDeleteModel(entry)}>
                Delete
              </button>
            </>
          )}
          {entry.state === 'active' && (
            <button type="button" className="btn" disabled title="Switch to another model first">
              Delete
            </button>
          )}
        </div>
      </div>
    )
  }

  const modelsSection = (
    <>
      <p className="hint">
        Multilingual weights from huggingface.co. Bigger is more accurate and slower; a model shows
        as downloaded only when its file is actually on disk, so deleting one in Finder shows up
        here too.
      </p>
      <div className="model-list">{catalog?.models.map(modelRow)}</div>
      {modelError && <Err>{modelError}</Err>}

      <h2>Voice activity detection</h2>
      <div className="model-row">
        <div className="model-main">
          <div className="model-title">
            <span className="model-label">{catalog?.vad.label ?? 'Silero'}</span>
            {catalog?.vad.downloaded && <span className="model-badge">Installed</span>}
            <span className="model-size">
              {formatBytes(catalog?.vad.diskBytes ?? catalog?.vad.sizeBytes ?? 0)}
            </span>
          </div>
          <p className="sub">{catalog?.vad.note}</p>
          {vadDl && downloadIndicator(vadDl)}
        </div>
        <div className="model-actions">
          <button type="button" className="btn" onClick={onDownloadVad} disabled={vadBusy}>
            {vadBusy ? 'Downloading…' : catalog?.vad.downloaded ? 'Re-download' : 'Download'}
          </button>
        </div>
      </div>
      {vadError && <Err>{vadError}</Err>}

      <p className="hint disk-usage">
        Models take up <strong>{formatBytes(catalog?.diskBytes ?? 0)}</strong> in{' '}
        <code>{catalog?.modelsDir ?? ''}</code>
      </p>
    </>
  )

  const dictionaryOverBudget = budget?.tokens != null && budget.tokens > budget.max

  const recognitionSection = (
    <>
      <div className="srow">
        <label className="srow-main">
          <span className="lb">Transcription language</span>
          <select className="sel"
            value={s.language}
            onChange={(e) => patch({ language: e.target.value as S['language'] })}
          >
            <option value="auto">Detect automatically</option>
            <option value="ru">Russian</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>

      <div className="srow">
        <label className="srow-main">
          <span className="lb">Speech detection threshold</span>
          <Slider
            min={MIN_VAD_THRESHOLD}
            max={MAX_VAD_THRESHOLD}
            step={0.05}
            value={s.vadThreshold}
            // Порог без модели VAD ни на что не влияет — ползунок неактивен,
            // пока модель не скачана, а не молча бесполезен.
            disabled={!s.vadModelPath}
            format={(v) => v.toFixed(2)}
            onChange={(vadThreshold) => patch({ vadThreshold })}
          />
        </label>
        <p className="sub">
          How confident the detector has to be before it calls a stretch of audio speech. Lower means
          it treats more sound as speech and cuts less; higher means stricter. Not the same thing as
          microphone gain — that one changes the audio, this one only decides what counts as speech.{' '}
          {!s.vadModelPath && 'Download the detector in Models to use it.'}
        </p>
      </div>

      {/* Тот же редактор с Vim-биндингами, что в панели и главном окне, — не
          textarea: словарь правят так же, как правят список, а не так, как
          пишут фразу (/ для поиска термина, dd чтобы выбросить строку).
          Значение неуправляемое, компонент зеркалит документ сюда сам —
          почему именно так, см. DictionaryField.tsx. */}
      <div className="srow stack">
        <DictionaryField
          initialValue={s.dictionary}
          onChange={(dictionary) => patch({ dictionary })}
        />
        <p className="sub">
          Say "задеплоим на Kubernetes" and whisper writes "Кубернетес". Put the words you say in
          English here — one per line (or separated by commas, both work) — and they come back
          spelled the way you typed them. An empty field passes nothing to whisper at all. The field
          is a Vim editor and opens ready to type. Press <code>Esc</code> for commands —{' '}
          <code>dd</code> to drop a term, <code>/</code> to search — and <code>i</code> to type again.
        </p>
      {/* Счётчик бюджета — единственное, что стоит между пользователем и
          тихой потерей терминов: whisper.cpp режет подсказку по 224 токенам
          С НАЧАЛА списка и молча. Показан всегда, а не только при
          переполнении: «сколько осталось» нужно знать ДО того, как дописал
          лишнее, а не после. Число — не оценка: его считает токенизатор самой
          модели (см. count_prompt_tokens). */}
      <p className="sub dictionary-budget">
        {budgetError ? (
          <Err>{budgetError}</Err>
        ) : budget === null ? (
          'Prompt budget: counting…'
        ) : budget.tokens === null ? (
          'Prompt budget: needs a model — the count comes from the tokenizer of the model ' +
          'you transcribe with. Download one in Models.'
        ) : dictionaryOverBudget ? (
          // Молчаливая обрезка — предупреждение, не ошибка: приложение работает.
          <Warn>
            Over the prompt budget: {budget.tokens} of {budget.max} tokens. Whisper cuts the
            prompt down to size from the top of the list, without saying so — the terms written
            first would stop being suggested. Shorten the list.
          </Warn>
        ) : (
          `Prompt budget: ${budget.tokens} of ${budget.max} tokens used.`
        )}
      </p>
      </div>

      {/* Smart Replace — здесь, а не в AI: замены локальные, без сети (см.
          settings-sections.ts). Словарь выше учит whisper СЛЫШАТЬ термин,
          пара ниже подставляет вместо услышанного точный текст. */}
      <h2>Smart Replace</h2>
      <p className="hint">
        Say a phrase, get exact text: "meeting link" becomes your actual link, "my email" becomes
        the address. The whole phrase is matched, case doesn't matter, and the swap happens on
        your Mac before the text reaches you — nothing is sent anywhere.
      </p>
      {s.smartReplaces.map((r) => (
        <div key={r.id} className="row-with-button replace-row">
          <input
            value={r.from}
            placeholder="When I say…"
            aria-label="Spoken phrase"
            onChange={(e) => patchReplace(r.id, { from: e.target.value })}
          />
          <input
            value={r.to}
            placeholder="…write this"
            aria-label="Replacement text"
            onChange={(e) => patchReplace(r.id, { to: e.target.value })}
          />
          <button type="button" className="btn" onClick={() => removeReplace(r.id)}>
            Delete
          </button>
        </div>
      ))}
      <div className="download">
        <button type="button" className="btn" onClick={addReplace}>
          Add replacement
        </button>
      </div>
    </>
  )

  const shortcutsSection = (
    <>
      <div className="srow">
        <label className="srow-main">
          <span className="lb">Hotkey</span>
          <ShortcutCapture
            value={s.hotkey}
            onChange={(accel) => patch({ hotkey: accel })}
            requireModifier
            modifierError={
              'A global hotkey needs at least one modifier (Ctrl, Alt, Shift, or Cmd) — otherwise ' +
              'it would capture this key in every app. Try a different combination.'
            }
            validate={conflictCheck('hotkey', validateHotkey)}
          />
        </label>
        {s.hotkeyOk === false && (
          <Err>The saved hotkey isn't active right now. Set a new one and save to fix it.</Err>
        )}
        <p className="sub">
          Hold this combination to record. The default <code>Cmd + T</code> is "New Tab" in most
          apps — a global hotkey intercepts it system-wide. Set a different combination above if
          that conflicts with how you work.
        </p>
      </div>

      <div className="srow">
        <label className="srow-main">
          <span className="lb">Capture selection</span>
          <ShortcutCapture
            value={s.captureHotkey}
            onChange={(accel) => patch({ captureHotkey: accel })}
            requireModifier
            modifierError={
              'A global hotkey needs at least one modifier (Ctrl, Alt, Shift, or Cmd) — otherwise ' +
              'it would capture this key in every app. Try a different combination.'
            }
            validate={conflictCheck('captureHotkey', validateHotkey)}
          />
        </label>
        <p className="sub">
          Select text in any app and press this to pull it into Slaive, where the AI actions can
          work on it. The default <code>Ctrl + Cmd + Space</code> avoids Spotlight
          (<code>Cmd + Space</code>) and input switching (<code>Ctrl + Space</code>). This needs the
          same Accessibility permission as Paste.
        </p>
      </div>

      <div className="srow">
        <label className="srow-main">
          <span className="lb">Paste shortcut</span>
          <ShortcutCapture
            value={s.pasteShortcut}
            onChange={(accel) => patch({ pasteShortcut: accel })}
            validate={conflictCheck('pasteShortcut')}
          />
        </label>
        <p className="sub">
          Pressing this while the panel is open and has recognized text pastes it back into the app
          you came from. Shown on the Paste button as a badge.
        </p>
      </div>

      <div className="srow">
        <label className="srow-main">
          <span className="lb">Copy shortcut</span>
          <ShortcutCapture
            value={s.copyShortcut}
            onChange={(accel) => patch({ copyShortcut: accel })}
            validate={conflictCheck('copyShortcut')}
          />
        </label>
        <p className="sub">
          Pressing this while the panel is open and has recognized text copies it to the clipboard.
          These two only work while the panel is focused — they don't register system-wide like the
          hotkey above.
        </p>
      </div>

      <div className="srow">
        <label className="srow-main">
          <span className="lb">Follow shortcut</span>
          <ShortcutCapture
            value={s.followShortcut}
            onChange={(accel) => patch({ followShortcut: accel })}
            requireModifier
            modifierError={FOLLOW_MODIFIER_ERROR}
            validate={conflictCheck('followShortcut')}
          />
        </label>
        <p className="sub">
          Hands the recognized text to the main window, where the AI actions live. Unlike Paste and
          Copy this one needs a modifier: the panel catches it before the text field does, so a bare
          key would stop reaching the editor at all. The default <code>Ctrl + F</code> takes{' '}
          <code>Ctrl + F</code> away from Vim's page-forward in that field — there is nothing to page
          through in a dictated phrase.
        </p>
      </div>

      <h2>Main window actions</h2>
      <p className="hint">
        Each action in the main window's menu has a shortcut, shown on its button. Like Paste and
        Copy these are window-level: they fire only while the main window is focused. A modifier is
        required — the text field there is a Vim editor, and a bare key would be taken away from
        editing. Cmd combinations are the safe ones: Vim has no Cmd in its grammar. Inside a
        submenu (the languages under Translate) the entries answer to <code>Cmd + 1</code>,{' '}
        <code>Cmd + 2</code> and so on by position — those aren't stored and can't be reassigned.
      </p>

      {/* Paste главного окна — своя строка, а не пункт ACTION_SHORTCUT_ROWS:
          тот список построен по узлам дерева действий (ActionShortcutKey), а
          Paste не действие меню и в дерево не входит — он отправляет готовый
          текст обратно в приложение-источник. */}
      <div className="srow">
        <label className="srow-main">
          <span className="lb">Paste</span>
          <ShortcutCapture
            value={s.mainPasteShortcut}
            onChange={(accel) => patch({ mainPasteShortcut: accel })}
            requireModifier
            modifierError={ACTION_MODIFIER_ERROR}
            validate={conflictCheck('mainPasteShortcut')}
          />
        </label>
        <p className="sub">
          Sends the text in the main window back to the app you dictated from — the same place the
          panel's Paste sends it. It has its own combination because the panel's default is a bare{' '}
          <code>Enter</code>, and in the main window Enter belongs to the editor.
        </p>
      </div>

      {/* Copy главного окна — своя строка по той же причине, что и Paste
          выше: не пункт дерева действий, а действие над готовым текстом. */}
      <div className="srow">
        <label className="srow-main">
          <span className="lb">Copy</span>
          <ShortcutCapture
            value={s.mainCopyShortcut}
            onChange={(accel) => patch({ mainCopyShortcut: accel })}
            requireModifier
            modifierError={ACTION_MODIFIER_ERROR}
            validate={conflictCheck('mainCopyShortcut')}
          />
        </label>
        <p className="sub">
          Copies the text in the main window to the clipboard. The default <code>Cmd + C</code>{' '}
          matches the panel's Copy — one habit for both windows; they never listen at the same time.
        </p>
      </div>

      {/* Accept — своя строка по той же причине, что и Paste выше: это шаг
          цикла применения, а не пункт дерева действий (ActionShortcutKey). */}
      <div className="srow">
        <label className="srow-main">
          <span className="lb">Accept</span>
          <ShortcutCapture
            value={s.acceptShortcut}
            onChange={(accel) => patch({ acceptShortcut: accel })}
            requireModifier
            modifierError={ACTION_MODIFIER_ERROR}
            validate={conflictCheck('acceptShortcut')}
          />
        </label>
        <p className="sub">
          Makes the model's proposal the text for good. The default{' '}
          <code>Shift + Cmd + Enter</code> is one notch stiffer than Paste's <code>Cmd + Enter</code>{' '}
          on purpose: accepting replaces what you had, and the text that was there is then only
          reachable through the editor's Undo.
        </p>
        <p className="sub">
          Going back a menu level and cancelling a proposal are both <code>Esc</code>, and that one
          can't be reassigned — it is the key every app uses for "get me out of here", and the main
          window also needs it literally for leaving Vim's insert mode and for closing the
          permission notice. Which of the two you get is written on screen: the <code>⎋</code> badge
          sits on <code>← Back</code> while the menu is live, and moves to <code>Cancel</code> while
          a request is running or a proposal is waiting for you.
        </p>
      </div>

      {ACTION_SHORTCUT_ROWS.map(({ key, label }) => (
        <div key={key} className="srow">
        <label className="srow-main">
          <span className="lb">{label}</span>
          <ShortcutCapture
            value={s[key]}
            // Приведение нужно только потому, что TS выводит у объекта с
            // вычисляемым ключом тип { [x: string]: string }; сам `key`
            // ограничен ActionShortcutKey, а значение — строкой, так что
            // приведение ничего не прячет.
            onChange={(accel) => patch({ [key]: accel } as Partial<S>)}
            validate={conflictCheck(key)}
            requireModifier
            modifierError={ACTION_MODIFIER_ERROR}
          />
        </label>
        </div>
      ))}
    </>
  )

  const aiSection = (
    <>
      <p className="hint">
        Dictated text is sent to a third-party provider only when you press an action button —
        never in the background, never just for opening this panel.
      </p>

      <div className="srow">
        <label className="srow-main">
          <span className="lb">Provider</span>
          <select className="sel"
            value={s.ai.provider}
            onChange={(e) => {
              const id = e.target.value
              // Защита и на фронте: попытка выбрать нереализованного
              // провайдера не проходит — `save_settings` всё равно бы её
              // отклонила, но лучше не давать зайти в это состояние вовсе.
              if (!isSelectable(aiProviders.find((p) => p.id === id))) return
              patch({ ai: { ...s.ai, provider: id } })
              setAiKeyDraft('')
              setAiTestResult('')
              setAiTestError('')
            }}
          >
            {aiProviders.map((p) => (
              <option key={p.id} value={p.id} disabled={!p.implemented}>
                {p.label}
                {!p.implemented ? ' — not implemented yet' : ''}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="srow stack">
        <label className="srow-main">
          <span className="lb">Model</span>
          <input
            value={aiConfig.model}
            placeholder={aiProviderInfo ? `e.g. ${aiProviderInfo.exampleModel}` : ''}
            onChange={(e) => patchAiProvider(s.ai.provider, { model: e.target.value })}
          />
        </label>
      </div>

      <div className="srow stack">
        <label className="srow-main">
          <span className="lb">API key</span>
          <input
            type="password"
            value={aiKeyDraft}
            placeholder={
              s.aiKeySet[s.ai.provider] ? 'Key saved — enter a new one to replace it' : 'Not set'
            }
            onChange={(e) => setAiKeyDraft(e.target.value)}
          />
        </label>
        {s.aiKeySet[s.ai.provider] ? (
          <Ok>Key saved</Ok>
        ) : (
          <span className="sub">No key saved for this provider yet.</span>
        )}
      </div>

      <div className="srow stack">
        <label className="srow-main">
          <span className="lb">Base URL (optional)</span>
          <input
            value={aiConfig.baseUrl ?? ''}
            placeholder={aiProviderInfo ? `Default: ${aiProviderInfo.defaultBaseUrl}` : ''}
            onChange={(e) => patchAiProvider(s.ai.provider, { baseUrl: e.target.value || null })}
          />
        </label>
        <p className="sub">
          Point this at anything that speaks the OpenAI chat completions protocol — OpenRouter,
          Ollama, a local proxy. Leave empty to use the provider's default address.
        </p>
      </div>
      <p className="ai-host">Requests go to: {aiHost}</p>

      <div className="download">
        <button
          type="button"
          className="btn"
          onClick={onTestAiConnection}
          disabled={aiTestBusy || !aiProviderInfo?.implemented}
        >
          {aiTestBusy ? 'Testing…' : 'Test connection'}
        </button>
      </div>
      {aiTestResult && <Ok>{aiTestResult}</Ok>}
      {aiTestError && <Err>{aiTestError}</Err>}

      {/* Языки перевода — в разделе AI, а не в Recognition: там язык ВХОДА
          для whisper, и две разные настройки с одинаковым словом «язык» в
          одном разделе читались бы как одна. Здесь это «что делают с уже
          распознанным текстом» — ровно подпись этого раздела. */}
      <h2>Translation languages</h2>
      <div className="srow stack">
        <label className="srow-main">
          <span className="lb">Languages</span>
          <textarea
            className="dictionary"
            rows={3}
            value={s.translateLanguages}
            placeholder={DEFAULT_TRANSLATE_LANGUAGES}
            onChange={(e) => patch({ translateLanguages: e.target.value })}
          />
        </label>
        <p className="sub">
          The Translate menu in the main window is built from this list — one language per line, or
          separated by commas. Plain names, the way you'd say them: the model understands "Spanish"
          as well as any code. The first nine get <code>Cmd + 1</code> … <code>Cmd + 9</code> in the
          order written here; a tenth and beyond still work, just without a number on the button.
          Leaving the field empty means "not chosen", not "no languages": the menu falls back to{' '}
          {DEFAULT_TRANSLATE_LANGUAGES}.
        </p>
        <p className="sub">Translate will offer: {translateMenuPreview}</p>
      </div>

      {/* Роли диктора — в AI, а не в Recognition: whisper они не касаются
          вовсе, это второй проход ПО УЖЕ РАСПОЗНАННОМУ тексту через того же
          провайдера, что и действия главного окна, — ровно подпись раздела. */}
      <h2>Dictor roles</h2>
      <p className="hint">
        A role tells the AI who is speaking, so it can fix what whisper misheard — "I'm a
        programmer, expect git, Kubernetes, deploy" brings the terms back. When a role is active
        (picked in the panel), every transcript takes one extra round trip to the provider above
        before you see the final text. No role active — nothing is sent anywhere, exactly as
        before.
      </p>
      {s.dictorRoles.map((role) => (
        <div key={role.id} className="role-card">
          <div className="srow stack">
            <label className="srow-main">
              <span className="lb">Role name</span>
              <div className="row-with-button">
                <input
                  value={role.name}
                  placeholder="e.g. Programmer"
                  onChange={(e) => patchRole(role.id, { name: e.target.value })}
                />
                <button type="button" className="btn" onClick={() => removeRole(role.id)}>
                  Delete
                </button>
              </div>
            </label>
          </div>
          <div className="srow stack">
            <label className="srow-main">
              <span className="lb">Prompt</span>
              <textarea
                className="dictionary"
                rows={3}
                value={role.prompt}
                placeholder="Who is speaking and what terms to expect — e.g. I'm a programmer; fix misheard tech terms like git, Kubernetes, endpoint."
                onChange={(e) => patchRole(role.id, { prompt: e.target.value })}
              />
            </label>
          </div>
        </div>
      ))}
      <div className="download">
        <button type="button" className="btn" onClick={addRole}>
          Add role
        </button>
      </div>

      {/* Авто-роль по приложению: пары правятся здесь, срабатывают в
          панели (см. roleForApp в dictor-roles.ts). Селектор ролей — из
          списка выше: привязывать можно только то, что существует. */}
      <h2>Auto role by app</h2>
      <p className="hint">
        Start dictating over Slack and get one role, over your editor and get another — without
        touching the selector. The match is by app name, case doesn't matter, a part of the name
        is enough ("code" matches "Code"). The first matching row wins. The binding applies per
        recording; the role picked in the panel stays as is.
      </p>
      {s.appRoles.map((r) => (
        <div key={r.id} className="row-with-button replace-row">
          <input
            value={r.app}
            placeholder="App name, e.g. Slack"
            aria-label="App name"
            onChange={(e) => patchAppRole(r.id, { app: e.target.value })}
          />
          <select
            className="sel"
            value={r.roleId}
            aria-label="Role for this app"
            onChange={(e) => patchAppRole(r.id, { roleId: e.target.value })}
          >
            <option value="" disabled>
              Pick a role…
            </option>
            {s.dictorRoles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name || '(unnamed)'}
              </option>
            ))}
          </select>
          <button type="button" className="btn" onClick={() => removeAppRole(r.id)}>
            Delete
          </button>
        </div>
      ))}
      <div className="download">
        <button type="button" className="btn" onClick={addAppRole}>
          Add binding
        </button>
      </div>

      {/* Журнал — в AI по доводу из settings-sections.ts: «что происходит с
          текстом после распознавания», хотя сети ему не нужно. Текстовое
          поле, не файловый диалог — тянуть плагин диалогов ради одного
          пути незачем (см. дизайн фичи). */}
      <h2>Journal</h2>
      <div className="srow stack">
        <label className="srow-main">
          <span className="lb">Journal file</span>
          <input
            value={s.journalPath}
            placeholder="/Users/you/Documents/journal.md"
            onChange={(e) => patch({ journalPath: e.target.value })}
          />
        </label>
        <p className="sub">
          A Journal button appears in the panel when a path is set. It appends the transcript to
          this markdown file with a timestamp — new entries go to the end, nothing else in the file
          is touched. Point it at your Obsidian daily-notes file or any .md you keep. Leave empty
          to turn the feature off.
        </p>
      </div>
    </>
  )

  const appearanceSection = (
    <>
      <div className="srow">
        <label className="srow-main">
          <span className="lb">Theme</span>
          <div className="row-with-button">
            <select className="sel"
              value={s.theme}
              onChange={(e) => {
                const theme = e.target.value as ThemePreference
                patch({ theme })
                // Красим окна сразу, до Save: как и с прозрачностью, тему
                // судят глазом. Своё окно красим напрямую, а не только через
                // событие: если emit откажет, то, где пользователь только что
                // выбрал, перекраситься обязано. Остальные окна не
                // пересоздаются, так что без события остались бы старой темы
                // до перезапуска; слушатель у каждого в main.tsx.
                applyTheme(document.documentElement, theme)
                emit(THEME_CHANGED_EVENT, theme).catch(() => {})
              }}
            >
              {THEME_PREFERENCES.map((t) => (
                <option key={t} value={t}>
                  {THEME_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
        </label>
      </div>
      <div className="srow">
        <label className="srow-main">
          <span className="lb">Window opacity</span>
          <Slider
            min={MIN_WINDOW_OPACITY}
            max={MAX_WINDOW_OPACITY}
            step={0.05}
            value={s.windowOpacity}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={(windowOpacity) => {
              patch({ windowOpacity })
              // Применяем на лету, отдельной командой, ДО Save: настройку
              // судят глазом, и цикл «выставил вслепую → сохранил →
              // посмотрел» для неё бессмысленен. Отказ глотаем — он означает
              // только «окно не отозвалось», и превращать его в красную
              // строку посреди перетаскивания ползунка не за что;
              // сохранение идёт обычным путём и об ошибке сообщит само.
              setWindowOpacity(windowOpacity).catch(() => {})
            }}
          />
        </label>
        <p className="sub">
          How much of what's behind Slaive shows through. This is the window's own opacity, so it
          covers everything — the panel, the main window, the settings window, title bars and all —
          and it takes effect as you drag, before you save.
        </p>
        <p className="sub">
          It stops at 50% on purpose. Below that, text stops reading against a busy wallpaper and the
          level track in the panel stops telling a denied microphone apart from a quiet room — which
          is the one thing that track is there for. At 100% nothing shows through at all: the panel's
          case is opaque by design, so this setting is the only thing that makes it see-through.
        </p>
      </div>
    </>
  )

  // Лицензия: статус читается с бэкенда (license.rs), не из settings.json.
  const licenseSection = (
    <>
      <p className="hint">
        {license === null
          ? 'Checking the license…'
          : license.state === 'licensed'
            ? 'Licensed — lifetime, all updates included. Thank you!'
            : license.state === 'trial'
              ? `Trial: ${license.daysLeft} ${license.daysLeft === 1 ? 'day' : 'days'} left. ` +
                'Everything works during the trial.'
              : 'Trial expired. Recording is paused until a license key is entered — ' +
                'your settings and already transcribed text are untouched.'}
      </p>
      {license?.state !== 'licensed' && (
        <>
          <div className="download">
            <button type="button" className="btn primary" onClick={() => void openBuyPage()}>
              Buy a license…
            </button>
          </div>
          <p className="hint">
            One-time purchase, no subscription: the key is yours forever, updates included. The
            checkout opens in your browser; the key arrives by email. Slaive is open source — you
            can always build it yourself for free. Buying the official signed build is what keeps
            the project alive.
          </p>
          <div className="srow stack">
          <label className="srow-main">
            <span className="lb">License key</span>
            <div className="row-with-button">
              <input
                value={licenseKeyDraft}
                placeholder="SLAIVE1-…"
                onChange={(e) => setLicenseKeyDraft(e.target.value)}
              />
              <button
                type="button"
                className="btn"
                disabled={!licenseKeyDraft.trim()}
                onClick={onActivateLicense}
              >
                Activate
              </button>
            </div>
          </label>
          {licenseError && <p className="sub"><Err>{licenseError}</Err></p>}
          </div>
        </>
      )}
    </>
  )

  const BODY: Record<SectionId, JSX.Element> = {
    audio: audioSection,
    models: modelsSection,
    recognition: recognitionSection,
    shortcuts: shortcutsSection,
    ai: aiSection,
    appearance: appearanceSection,
    license: licenseSection,
  }

  const current = SECTIONS.find((sec) => sec.id === section) ?? SECTIONS[0]

  // Идущие загрузки одной строкой. Индикатор ставим на пункт Models в левом
  // столбце, а не в подвал рядом с Save и не отдельной плашкой: столбец виден
  // из любого раздела, а Models — ровно то место, куда человек пойдёт смотреть
  // подробности, так что признак активности стоит там же, где на него можно
  // нажать. Подвал бы для этого не годился: там кнопка сохранения формы, и
  // строка про сеть рядом с ней читалась бы как «сохранение идёт».
  const downloads = summarize([modelDl, vadDl])

  return (
    <div className="settings chassis chassis-flush">
      <nav className="settings-nav">
        {SECTIONS.map((sec) => (
          <button
            key={sec.id}
            type="button"
            className={`settings-nav-item ${sec.id === section ? 'selected' : ''}`}
            onClick={() => setSection(sec.id)}
          >
            <span className="settings-nav-row">
              {sec.title}
              {sec.id === 'models' && downloads && (
                <span className="nav-download-percent">
                  {/* Длина неизвестна — процента нет, но многоточие всё равно
                      отвечает на главный вопрос: процесс жив. */}
                  {downloads.percent === null ? '…' : `${downloads.percent}%`}
                </span>
              )}
            </span>
            {sec.id === 'models' && downloads && (
              <span className="nav-download" title={`Downloading ${downloads.label}`}>
                {/* Без value полоса становится бегущей — единственный честный
                    вид, когда длина неизвестна: заполненная на ноль выглядела
                    бы как застрявшая. */}
                {downloads.percent === null ? (
                  <progress />
                ) : (
                  <progress value={downloads.percent} max={100} />
                )}
                <span className="nav-download-speed">{downloads.speed || 'starting…'}</span>
              </span>
            )}
          </button>
        ))}
      </nav>

      <div className="settings-pane">
        <header className="settings-pane-head">
          <h1>{current.title}</h1>
          <p className="hint">{current.summary}</p>
        </header>
        <div className="settings-body">{BODY[current.id]}</div>
        <footer className="settings-foot">
          <button className="btn primary" type="button" onClick={onSave}>
            Save
          </button>
          {saved && <Ok>Saved</Ok>}
          {saveError && <Err>{saveError}</Err>}
          {version && <span className="settings-version">Slaive {version}</span>}
        </footer>
      </div>
    </div>
  )
}
