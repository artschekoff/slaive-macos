import { invoke } from '@tauri-apps/api/core'
import type { AiSettings } from './ai.ts'
import type { AppRole, DictorRole } from './dictor-roles.ts'
import type { SmartReplace } from './smart-replace.ts'
import type { RecentAction } from './recent-actions.ts'
import type { ThemePreference } from './theme.ts'

export type Settings = {
  hotkey: string
  /** Глобальный хоткей захвата выделенного текста из чужого приложения. */
  captureHotkey: string
  modelPath: string | null
  language: 'auto' | 'ru' | 'en'
  /** Тема окон: 'system' — как в macOS (по умолчанию), иначе явный выбор. */
  theme: ThemePreference
  /** Optional VAD model path. `null` means VAD is off — transcription still works. */
  vadModelPath: string | null
  /** Window-level shortcut (see shortcut.ts format) that pastes the transcript
   *  back into the source app. Not a global hotkey — only active while the
   *  overlay panel is open and focused. Default "Enter". */
  pasteShortcut: string
  /** Window-level shortcut that copies the transcript to the clipboard.
   *  Same scoping as pasteShortcut. Default "Super+KeyC" (Cmd+C). */
  copyShortcut: string
  /** Window-level shortcut that hands the transcript to the main window
   *  (the panel's Follow button). Same scoping as pasteShortcut, but a
   *  modifier is required: the panel catches it on the capture phase and stops
   *  it there, so a bare key would be taken away from the Vim editor.
   *  Default "Super+KeyF" (Cmd+F) — Cmd+F is also Fix in the main window, but
   *  Follow lives in the panel and Fix in the main window, and only one
   *  window is focused at a time, so the two never fire together. */
  followShortcut: string
  /** Window-level shortcuts for the main window's action menu (see
   *  action-shortcuts.ts). Same scoping as pasteShortcut/copyShortcut: they
   *  only fire while the main window is focused, never system-wide. */
  translateShortcut: string
  askAiShortcut: string
  generateShortcut: string
  fixShortcut: string
  shortenShortcut: string
  summarizeShortcut: string
  /** Window-level shortcut for the main window's Paste button. Separate from
   *  `pasteShortcut` only because of the key, not the action: the overlay's
   *  default is a bare Enter, which its editor hands to a Vim action; the main
   *  window has no such action, so a bare Enter there would mean what it means
   *  in any editor — a new line. Default "Super+Enter" (Cmd+Return). */
  mainPasteShortcut: string
  /** Window-level shortcut for the main window's Copy button. Separate field
   *  from the panel's `copyShortcut` for the same reason as the Paste pair:
   *  per-window combinations, same action. Default "Super+KeyC". */
  mainCopyShortcut: string
  /** Window-level shortcut for Accept — the step that makes the model's
   *  proposal the text for good. Deliberately stiffer than Paste: accepting
   *  replaces what the user had, and the previous text is then only reachable
   *  through the editor's Undo. Default "Shift+Super+Enter" (Shift+Cmd+Return).
   *  Its counterpart Cancel is Escape and is not stored — see ESCAPE_SHORTCUT
   *  in action-shortcuts.ts. */
  acceptShortcut: string
  /** AI provider settings — model + base URL per provider. Keys live in the
   *  Keychain, never here (see `aiKeySet` below and `set_ai_key`). */
  ai: AiSettings
  /** Target languages of the main window's Translate submenu, as plain names
   *  separated by commas or newlines — "English, Spanish, Russian". Not ISO
   *  codes: the model reads a name just as well, and a name list is editable in
   *  one field. The submenu is built from this at render time (see
   *  `buildActionTree`), so editing it changes the menu with no code change.
   *  Empty means "not chosen" and falls back to the three defaults — an empty
   *  list could only produce a dead submenu. */
  translateLanguages: string
  /** Microphone gain multiplier applied to the PCM handed to VAD and whisper.
   *  Never applied to the level track — that one keeps showing the raw signal
   *  (see `apply_gain` in audio.rs). 1.0 = untouched, range 0.5–10. */
  micGain: number
  /** Speech detection threshold for VAD (Silero), 0.1–0.9, default 0.5 (the
   *  whisper.cpp default). NOT microphone sensitivity — that's `micGain`. */
  vadThreshold: number
  /** Recording device name as `cpal` reports it. `null` = "System default",
   *  meaning follow the system — NOT "pin to whatever is default today". */
  inputDevice: string | null
  /** Mute the system output while recording (see system_audio.rs): a
   *  playing video or music doesn't end up in the dictation. Replaces the
   *  removed VPIO echo cancellation — prevention instead of subtraction. */
  muteSystemAudio: boolean
  /** High-pass filter at 80 Hz applied before speech detection and
   *  transcription: cuts room rumble and fan hum, which carry no speech.
   *  Never applied to the raw recording (Play, history) — like `micGain`,
   *  it's a recognition parameter, not a property of the recording. */
  highPassFilter: boolean
  /** How opaque the app's windows are, 0.5–1.0, default 0.9. Applied as the
   *  native window alpha (`NSWindow.alphaValue`), so it covers the whole
   *  window — web content, the native title bar and the shadow alike — not
   *  just what CSS can reach. One value for all three windows.
   *
   *  The floor is 0.5 on purpose: below that, text stops reading against a
   *  busy wallpaper and the window itself stops being distinguishable from
   *  whatever is behind it. */
  windowOpacity: number
  /** User's term list, fed to whisper's `initial_prompt` (see
   *  `whisper::initial_prompt`). Empty = the parameter isn't passed at all. */
  dictionary: string
  /** Dictor roles for the optional AI pass over the transcript — name +
   *  prompt each, edited in Settings (see dictor-roles.ts). Empty = the
   *  feature isn't set up and the panel shows no role selector. */
  dictorRoles: DictorRole[]
  /** id of the active role, or `null` = editing off (the default): the
   *  whisper text goes to the user untouched and nothing hits the network. */
  dictorRole: string | null
  /** Target language for auto-translation. Empty = off (the default): text
   *  goes out as-is. Set = the same AI pass as the role translates the text
   *  into it (see buildRoleSystemPrompt), with or without a role. A language
   *  name, not a code — picked from translateLanguages in the panel. */
  targetLanguage: string
  /** Target language for the MAIN window, independent of targetLanguage:
   *  captured/typed text there can translate into a different language than
   *  dictation. Empty = off. Applied to text arriving via follow:text. */
  mainTargetLanguage: string
  /** Smart Replace pairs, applied to the finished transcript on the
   *  frontend (see smart-replace.ts). Empty = the feature isn't set up. */
  smartReplaces: SmartReplace[]
  /** App → role bindings for the automatic dictor role (see roleForApp in
   *  dictor-roles.ts). Empty = the feature isn't set up. */
  appRoles: AppRole[]
  /** Path to the user's markdown journal file. Empty = the feature is off
   *  and the panel shows no Journal button. */
  journalPath: string
}

export type SettingsResponse = Settings & {
  /** C1.4: false, если последняя попытка зарегистрировать хоткей провалилась. */
  hotkeyOk: boolean
  /** provider id -> whether a key is stored for it in the Keychain. The key
   *  itself never appears here or anywhere else in the frontend. */
  aiKeySet: Record<string, boolean>
  /** Peak amplitude of the last recording BEFORE gain — the reference point
   *  for the gain slider. `null` until something has been recorded in this
   *  run. Updated live through the `rec:peak` event while Settings is open. */
  lastPeak: number | null
}

export const getSettings = () => invoke<SettingsResponse>('get_settings')
export const saveSettings = (settings: Settings) => invoke<void>('save_settings', { settings })
export const hideOverlay = () => invoke<void>('hide_overlay')

/** Applies window opacity right away, without writing anything to disk — the
 *  slider calls this on every move. A visual setting judged by eye can't ask
 *  the user to save first and look second. Saving still happens the ordinary
 *  way, through `saveSettings` with the rest of the form. */
export const setWindowOpacity = (opacity: number) =>
  invoke<void>('set_window_opacity', { opacity })

/** `missing` — no file on disk; `downloaded` — file present but another model
 *  is in use; `active` — this is the one transcription runs on. Decided from
 *  the file on disk, never from the settings entry: the file may have been
 *  deleted outside the app. */
export type ModelState = 'missing' | 'downloaded' | 'active'

export type ModelEntry = {
  id: string
  label: string
  /** What this model is actually like in practice — the line that helps pick. */
  note: string
  /** Size in the repository, bytes (verified against huggingface metadata). */
  sizeBytes: number
  state: ModelState
  /** Real size on disk, present only when the file exists. */
  diskBytes: number | null
  path: string | null
}

export type VadEntry = {
  label: string
  note: string
  sizeBytes: number
  downloaded: boolean
  diskBytes: number | null
}

export type ModelCatalog = {
  models: ModelEntry[]
  vad: VadEntry
  /** Total taken by the models folder, bytes. */
  diskBytes: number
  modelsDir: string
}

export type Progress = { downloaded: number; total: number }

export const listModels = () => invoke<ModelCatalog>('list_models')
export const downloadModel = (id: string) => invoke<string>('download_model', { id })

/** Makes an already-downloaded model the active one — writes its path into
 *  settings. Replaces hand-editing the model path. */
export const useModel = (id: string) => invoke<string>('use_model', { id })

/** Deletes a downloaded model. Refuses on the active one — the app would be
 *  left without transcription. No confirmation: it re-downloads with one click. */
export const deleteModel = (id: string) => invoke<void>('delete_model', { id })

/** Downloads the (single, fixed) VAD model. No id — there is no size choice for it. */
export const downloadVadModel = () => invoke<string>('download_vad_model')

export type InputDevices = {
  devices: string[]
  /** Name of the current system default — a caption for the "System default"
   *  entry only. Picking it never pins that name into settings. */
  defaultDevice: string | null
}

/** Enumerates recording devices. Called on demand (a Refresh button), not once
 *  at startup: an iPhone comes and goes, and that can't require a restart. */
export const listInputDevices = () => invoke<InputDevices>('list_input_devices')

export const startRecording = () => invoke<void>('start_recording')
export const stopRecording = () => invoke<void>('stop_recording')

/** A language the panel can force a recording to be re-read as. `'auto'` is
 *  not a whisper language code — it is the request to detect again. */
export type ForcedLanguage = 'auto' | Settings['language']

/** Result of re-reading the already-recorded audio under a forced language. */
export type RetranscribeResult = {
  /** The whole transcript, not a fragment: re-transcription recomputes all of
   *  the accumulated audio, because the whole accumulated text is what it
   *  replaces. */
  text: string
  /** Display name of the language this pass ran in, or null when there is
   *  nothing to report (see `language_report` in whisper.rs). */
  language: string | null
  /** The language was imposed rather than detected. False for `'auto'`,
   *  which is a request to detect again. */
  forced: boolean
  durationSecs: number
}

/** Re-reads the audio that is already recorded under a language the user
 *  picks, and returns the text instead of emitting it: the caller has to
 *  snapshot the editor's current content for Undo before replacing it, and it
 *  is the caller who knows when that is (see Overlay.tsx).
 *
 *  Rejects — leaving the panel's text untouched — when a pass is already
 *  running, while a recording is in flight, when nothing is recorded yet, or
 *  when whisper returns no text in that language.
 *
 *  One-off: the choice applies to this recording only. Recognition settings
 *  are not written and keep being the standing preference. */
export const retranscribe = (language: ForcedLanguage) =>
  invoke<RetranscribeResult>('retranscribe', { language })

/** PCM последней завершённой записи (16 кГц моно) для воспроизведения через WebAudio. */
export const getLastRecording = () => invoke<number[] | null>('get_last_recording')

/** Tells the backend whether the overlay editor currently holds any text.
 *  Only the boolean — the transcript itself never crosses this boundary.
 *  Together with overlay window visibility this is the whole append rule
 *  (see `is_append_session` in commands.rs). */
export const setOverlayHasText = (hasText: boolean) =>
  invoke<void>('set_overlay_has_text', { hasText })

// В каком виде вставлять. 'verbatim' — как есть (диктовка или Markdown-исходник),
// 'plain' — срезать разметку, 'rich' — развернуть Markdown в живой HTML. См.
// PasteFormat в commands.rs. Отсутствие аргумента (оверлей) — 'verbatim'.
export type PasteFormat = 'verbatim' | 'plain' | 'rich'
export const pasteText = (text: string, format: PasteFormat = 'verbatim') =>
  invoke<void>('paste_text', { text, format })
export const copyText = (text: string) => invoke<void>('copy_text', { text })

export type PrivacyPane = 'automation' | 'accessibility'
export const openPrivacyPane = (pane: PrivacyPane) => invoke<void>('open_privacy_pane', { pane })

/** C1 / hotkey capture: разбирает строку через global-hotkey, не регистрируя её. */
export const validateHotkey = (hotkey: string) => invoke<void>('validate_hotkey', { hotkey })

export const listAiProviders = () => invoke<import('./ai.ts').AiProviderInfo[]>('list_ai_providers')

/** Кладёт ключ провайдера в Keychain. Ключ никогда не читается обратно —
 *  только признак "задан" через `getSettings().aiKeySet`. */
export const setAiKey = (provider: string, key: string) =>
  invoke<void>('set_ai_key', { provider, key })

/** Кнопка "Проверить связь": короткий пробный запрос к текущему провайдеру.
 *  Единственное место в настройках, откуда уходит реальный сетевой запрос к
 *  ИИ — только по явному нажатию. */
export const testAiConnection = () => invoke<string>('test_ai_connection')

/** Действие меню главного окна (Translate/Ask AI/Fix/Shorten/Summarize) —
 *  единственная сетевая точка входа этого окна, вызывается ТОЛЬКО по явному нажатию
 *  действия (см. бриф главного окна: ни при открытии окна, ни при получении
 *  текста запросов быть не должно). system/user собираются во фронтенде
 *  (см. action-tree.ts) — сама команда лишь резолвит провайдера и шлёт запрос. */
export const runAiAction = (system: string, user: string) =>
  invoke<string>('run_ai_action', { system, user })

/** Прерывает текущий запрос к ИИ. Без этого Cancel отпускал бы только
 *  интерфейс, а HTTP доигрывал бы в фоне, списывая токены за ответ, который
 *  никто не увидит. */
export const cancelAiAction = () => invoke<void>('cancel_ai_action')

/** Switches the active dictor role from the panel's selector — a narrow
 *  command instead of a full `saveSettings`: the panel has no settings form,
 *  and one changed field shouldn't ride through hotkey re-registration.
 *  `null` turns the AI pass off. Persists and emits `settings:changed`. */
export const setDictorRole = (role: string | null) =>
  invoke<void>('set_dictor_role', { role })

/** Target auto-translation language from the panel selector. Narrow command
 *  for the same reason as setDictorRole. Empty string turns translation off.
 *  Persists and emits `settings:changed`. */
export const setTargetLanguage = (language: string) =>
  invoke<void>('set_target_language', { language })

/** Target auto-translation language for the MAIN window, independent of the
 *  panel's. Empty string turns it off. Persists and emits `settings:changed`. */
export const setMainTargetLanguage = (language: string) =>
  invoke<void>('set_main_target_language', { language })

/** Appends a finished transcript to the user's markdown journal. The entry
 *  arrives fully formatted (see journal.ts) — the backend only appends; the
 *  file path comes from settings, never from the caller. */
export const appendJournal = (entry: string) => invoke<void>('append_journal', { entry })

/** Mirror of `LicenseStatus` in license.rs (serde tag = "state"). */
export type LicenseStatus =
  | { state: 'licensed' }
  | { state: 'trial'; daysLeft: number }
  | { state: 'expired' }

/** Current license/trial state. The first call of an installation starts
 *  the trial clock. */
export const licenseStatus = () => invoke<LicenseStatus>('license_status')

/** Validates and stores a license key; resolves with the fresh status or
 *  rejects with a human-readable reason. */
export const activateLicense = (key: string) =>
  invoke<LicenseStatus>('activate_license', { key })

/** Opens the Paddle checkout page in the default browser. */
export const openBuyPage = () => invoke<void>('open_buy_page')

/** One row of the Setup window (mirror of `SetupCheck` in commands.rs). */
export type SetupCheck = {
  id: string
  title: string
  detail: string
  ok: boolean
  required: boolean
  /** Label for the fix button; absent when the check passed. */
  action: string | null
}

/** Setup window report: `initial` is true until the onboarding was
 *  completed once (the OK button writes the marker). */
export type SetupReport = {
  initial: boolean
  /** The window was opened by startup automation (not from the tray) and
   *  may hide itself once every required check passes. */
  autoOpened: boolean
  checks: SetupCheck[]
}

/** All setup checks at once. The Automation probe inside may show the
 *  system consent dialog and wait for the answer — call this only from the
 *  Setup window, where that dialog is expected. */
export const setupReport = () => invoke<SetupReport>('setup_report')

/** Finishes the one-time onboarding: persists the marker and hides the
 *  Setup window. */
export const setupMarkComplete = () => invoke<void>('setup_mark_complete')

/** Hides the auto-opened Setup window once everything required is green. */
export const hideSetupWindow = () => invoke<void>('hide_setup_window')

/** Fix button of one check: opens the matching System Settings pane or the
 *  app's settings section. */
export const resolveSetup = (id: string) => invoke<void>('resolve_setup', { id })

/** Право на отправку синтетических нажатий (Accessibility) — тот же
 *  источник правды, что использует paste_text перед реальной попыткой.
 *  Overlay зовёт это ДО paste_text, чтобы решить, показывать ли модальный
 *  слой сразу, не проходя через заведомо провальную попытку вставки. */
export const checkAccessibilityPermission = () => invoke<boolean>('check_accessibility_permission')

/** Открывает окно настроек — используется кнопками "Open Settings" вне
 *  оверлея (модальный слой права уже использует openPrivacyPane напрямую;
 *  эта команда — для мест, которым нужно окно целиком, а не конкретный
 *  раздел System Settings, например баннер ошибки провайдера в главном окне). */
export const openSettingsWindow = () => invoke<void>('open_settings_window')

/** Follow из оверлея: главное окно получает текущий текст и поднимается
 *  наверх, оверлей прячется. См. follow_to_main_window в Rust — окно-синглтон,
 *  второе не создаётся. */
export const followToMainWindow = (text: string) => invoke<void>('follow_to_main_window', { text })

/** Name and icon of the app the dictation came from — the same `prev_app_pid`
 *  `paste_text` restores focus to, resolved the same way the overlay's header
 *  is resolved (no AppleScript, no permission prompt).
 *
 *  `null` means there is no target at all: either the window was opened
 *  without a preceding dictation, or that app has quit since. Both show the
 *  same way — an explanatory header and a disabled Paste button. */
export type SourceApp = { name: string; icon: string | null }
export const getSourceApp = () => invoke<SourceApp | null>('get_source_app')

/** One entry of the transcript history, as it is stored on disk (one JSON
 *  object per line in `history.jsonl`). The audio is never stored — only the
 *  text, when it happened and how long the recording was.
 *
 *  `id` is the creation time in UTC milliseconds and doubles as the
 *  identifier (see `history.rs`): unique, human-readable in the file itself,
 *  and it needs neither a uuid dependency nor a counter on disk. */
export type HistoryEntry = {
  id: number
  text: string
  /** Seconds of audio behind this text. On an append session this covers the
   *  whole accumulated recording, matching the accumulated text. */
  durationSecs: number
}

/** Reads the history, newest first — the order the tile grid shows it in. */
export const listHistory = () => invoke<HistoryEntry[]>('list_history')

/** Appends one transcript to the history. Called by the overlay right after a
 *  transcript lands in its editor, not by the backend: on an append session
 *  the resulting text exists only in the editor document (the backend sends
 *  just the new fragment, so hand edits survive), and the history must hold
 *  the resulting text. Failed or too-short recordings never reach this, since
 *  the overlay only calls it on a `transcript` event.
 *
 *  Returns the id of the new entry. The overlay keeps it for the rest of the
 *  session and grows that one entry with `updateHistoryEntry` instead of
 *  writing a second, near-identical tile per append. */
export const addHistoryEntry = (text: string, durationSecs: number) =>
  invoke<number>('add_history_entry', { text, durationSecs })

/** Replaces the text and duration of the session's existing entry, so one
 *  dictation session is one history tile however many times it was appended
 *  to. Returns the id the text now lives under — normally the same one, but a
 *  new one if the entry had been deleted or evicted meanwhile.
 *
 *  Only ever called when a new transcript arrives. Hand edits never reach it:
 *  the history records what was said, not what the document currently says. */
export const updateHistoryEntry = (id: number, text: string, durationSecs: number) =>
  invoke<number>('update_history_entry', { id, text, durationSecs })

/** Dictionary size against whisper's prompt budget, counted by the tokenizer
 *  of the selected model — not estimated from length. There is no second
 *  estimate on this side any more: measured on a real model, characters per
 *  token range from 1.5 (acronym lists) to 6.2 (English prose), so any
 *  length-based formula is off by up to 2x in both directions.
 *
 *  `tokens` is null when no model is installed, which is the one case nothing
 *  can be counted — and also the case where the dictionary is unused anyway.
 *  The call can take a second the first time: it loads the model into the
 *  same cache transcription uses. */
export type PromptBudget = { tokens: number | null; max: number }
export const countPromptTokens = (dictionary: string) =>
  invoke<PromptBudget>('count_prompt_tokens', { dictionary })

export const deleteHistoryEntry = (id: number) => invoke<void>('delete_history_entry', { id })

/** Wipes the history. Irreversible — the UI asks for confirmation first. */
export const clearHistory = () => invoke<void>('clear_history')

/** One remembered action of the main window's menu — a PATH through the action
 *  tree plus its parameter, which is what an action actually is. The type
 *  lives with the logic that builds and resolves it (`recent-actions.ts`), the
 *  same split as `AiSettings` above; the file on disk holds exactly this shape
 *  (see `src-tauri/src/recent_actions.rs`).
 *
 *  `query` is the user's own text, held to the same rule as a transcript: it
 *  never reaches a log line, and a single entry can be deleted (see
 *  `forgetRecentAction`). */
export type { RecentAction }

/** Reads the remembered actions, most recent first — the order they stand in
 *  at the root of the menu. */
export const listRecentActions = () => invoke<RecentAction[]>('list_recent_actions')

/** Moves an action to the top of the remembered list and returns the new list.
 *  Called when an action is STARTED, not when its proposal is accepted: the
 *  list answers "what do I reach for", and an action cancelled because the
 *  proposal was poor is exactly the one that gets repeated.
 *
 *  Repeating the same action moves it up instead of adding a second copy; for
 *  `Ask AI` only a matching query counts as the same action. Returns the whole
 *  resulting list, so the window never has to read the file back to find out
 *  what the order became. */
export const touchRecentAction = (path: string[], query: string) =>
  invoke<RecentAction[]>('touch_recent_action', { path, query })

/** Removes one action from the remembered list and returns the new list.
 *  Exists for the same reason the history has per-entry delete: an `Ask AI`
 *  query is personal text, and someone may have asked something they don't
 *  want to see in the window every time. */
export const forgetRecentAction = (path: string[], query: string) =>
  invoke<RecentAction[]>('forget_recent_action', { path, query })

/** Убирает главное окно и возвращает Dock-иконку (activation policy) в
 *  Accessory — тот же путь, которым окно уходит по крестику (см.
 *  hide_main_window в Rust). Зовётся после успешной вставки. */
export const hideMainWindow = () => invoke<void>('hide_main_window')
