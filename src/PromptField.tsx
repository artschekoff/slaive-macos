import { useEffect, useRef, type MutableRefObject } from 'react'
import { EditorState, Compartment } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import {
  transcriptEditorExtensions,
  enterInsertMode,
  watchVimMode,
  type VimMode,
} from './transcript-editor'

type Props = {
  /** Начальное содержимое — один раз, при монтировании; дальше источник
   *  истины — документ CodeMirror, `onChange` зеркалит его наружу (тот же
   *  контракт, что у DictionaryField). */
  initialValue: string
  onChange: (value: string) => void
  /** Enter без Shift. Shift+Enter — обычный перенос строки. */
  onSubmit: () => void
  onModeChange: (mode: VimMode) => void
  placeholder: string
  disabled: boolean
  onFocus?: () => void
  onBlur?: () => void
  /** Живой EditorView наружу — главному окну нужен фокус и дописывание
   *  надиктованного (см. dictation:text в MainWindow.tsx). */
  viewRef: MutableRefObject<EditorView | null>
}

/** Поле запроса Ask AI — тот же редактор с Vim, что и текст главного окна,
 *  а не <input>: все те же движения и режимы, своё INSERT по умолчанию (как
 *  у словаря настроек — поле выглядит обычным полем формы, первое нажатие
 *  должно печатать, а не командовать). */
export function PromptField({
  initialValue,
  onChange,
  onSubmit,
  onModeChange,
  placeholder,
  disabled,
  onFocus,
  onBlur,
  viewRef,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const latest = useRef({ onChange, onSubmit, onModeChange })
  useEffect(() => {
    latest.current = { onChange, onSubmit, onModeChange }
  })
  const initialRef = useRef(initialValue)
  const editable = useRef(new Compartment())

  useEffect(() => {
    const parent = containerRef.current
    if (!parent) return
    const view = new EditorView({
      state: EditorState.create({
        doc: initialRef.current,
        extensions: [
          ...transcriptEditorExtensions({
            onDocText: (text) => latest.current.onChange(text),
            placeholderText: placeholder,
          }),
          editable.current.of(EditorView.editable.of(!disabled)),
        ],
      }),
      parent,
    })
    viewRef.current = view
    const unwatch = watchVimMode(view, (mode) => latest.current.onModeChange(mode))
    enterInsertMode(view)
    return () => {
      unwatch()
      view.destroy()
      viewRef.current = null
    }
    // placeholder и disabled живут в компартменте/эффекте ниже, редактор по
    // ним не пересоздаётся.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: editable.current.reconfigure(EditorView.editable.of(!disabled)),
    })
  }, [disabled, viewRef])

  return (
    <div
      className={`transcript-field mw-prompt-field${disabled ? ' is-disabled' : ''}`}
      ref={containerRef}
      onFocusCapture={onFocus}
      onBlurCapture={onBlur}
      // На перехвате — раньше CodeMirror и Vim: Enter в любом режиме
      // отправляет, иначе в INSERT он вставлял бы перенос, а в NORMAL уходил
      // бы в глобальный no-op slaivePaste (см. Overlay.tsx).
      onKeyDownCapture={(e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          e.stopPropagation()
          if (!disabled) latest.current.onSubmit()
        }
      }}
    />
  )
}
