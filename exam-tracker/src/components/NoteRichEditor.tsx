import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import {
  applyEditorFormat,
  editorHtmlToMarkdown,
  markdownToEditorHtml,
  placeCaretEnd,
  type EditorFormatCmd,
} from '../utils/noteEditorHtml'

export type NoteRichEditorHandle = {
  focus: () => void
  apply: (cmd: EditorFormatCmd, arg?: string) => void
  getMarkdown: () => string
  setMarkdown: (md: string, opts?: { caretEnd?: boolean }) => void
  el: () => HTMLDivElement | null
}

type Props = {
  value: string
  onChange: (markdown: string) => void
  className?: string
  placeholder?: string
  onFocus?: () => void
  onBlur?: () => void
  onKeyDown?: (e: ReactKeyboardEvent<HTMLDivElement>) => void
  onSelect?: () => void
}

/**
 * WYSIWYG block editor — shows real bold/headings, stores markdown.
 */
export const NoteRichEditor = forwardRef<NoteRichEditorHandle, Props>(
  function NoteRichEditor(
    {
      value,
      onChange,
      className,
      placeholder,
      onFocus,
      onBlur,
      onKeyDown,
      onSelect,
    },
    ref,
  ) {
    const elRef = useRef<HTMLDivElement>(null)
    const lastMd = useRef(value)
    const focused = useRef(false)

    useEffect(() => {
      const el = elRef.current
      if (!el) return
      // Don't clobber while typing
      if (focused.current && document.activeElement === el) return
      if (value === lastMd.current && el.innerHTML) return
      el.innerHTML = markdownToEditorHtml(value)
      lastMd.current = value
      autoSize(el)
    }, [value])

    useImperativeHandle(ref, () => ({
      focus: () => elRef.current?.focus(),
      el: () => elRef.current,
      getMarkdown: () => {
        if (!elRef.current) return lastMd.current
        return editorHtmlToMarkdown(elRef.current)
      },
      setMarkdown: (md, opts) => {
        const el = elRef.current
        if (!el) return
        el.innerHTML = markdownToEditorHtml(md)
        lastMd.current = md
        onChange(md)
        autoSize(el)
        if (opts?.caretEnd) placeCaretEnd(el)
      },
      apply: (cmd, arg) => {
        const el = elRef.current
        if (!el) return
        applyEditorFormat(el, cmd, arg)
        emit()
        autoSize(el)
      },
    }))

    const emit = () => {
      const el = elRef.current
      if (!el) return
      const md = editorHtmlToMarkdown(el)
      lastMd.current = md
      onChange(md)
      el.classList.toggle('is-empty', !md.trim())
    }

    const onInput = (_e: FormEvent<HTMLDivElement>) => {
      emit()
      if (elRef.current) autoSize(elRef.current)
    }

    const handleFocus = () => {
      focused.current = true
      onFocus?.()
    }

    const handleBlur = (_e: FocusEvent<HTMLDivElement>) => {
      focused.current = false
      emit()
      onBlur?.()
    }

    return (
      <div
        ref={elRef}
        className={`an-rich-editor an-pad-text${className ? ` ${className}` : ''}${
          !value.trim() ? ' is-empty' : ''
        }`}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        data-placeholder={placeholder || 'Write…'}
        onInput={onInput}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onKeyDown={onKeyDown}
        onMouseUp={onSelect}
        onKeyUp={onSelect}
        onClick={onSelect}
      />
    )
  },
)

function autoSize(el: HTMLDivElement) {
  el.style.minHeight = '0'
  const min = el.classList.contains('title') ? 44 : 64
  el.style.minHeight = `${Math.max(min, el.scrollHeight)}px`
}
