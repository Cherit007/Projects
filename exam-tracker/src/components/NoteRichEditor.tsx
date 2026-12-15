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
  getHtml: () => string
  setMarkdown: (md: string, opts?: { caretEnd?: boolean }) => void
  /** Insert markdown as HTML at the current caret (keeps undo stack). */
  insertMarkdownAtCaret: (md: string) => void
  /** Insert plain text at caret (Ctrl+Shift+V). */
  insertPlainTextAtCaret: (text: string) => void
  /** Re-read DOM → markdown after undo/redo. */
  syncFromDom: () => void
  undo: () => void
  redo: () => void
  el: () => HTMLDivElement | null
}

type Props = {
  value: string
  /** Exact saved contentEditable HTML — preferred over markdown on mount. */
  html?: string
  onChange: (markdown: string, html: string) => void
  className?: string
  placeholder?: string
  onFocus?: () => void
  onBlur?: () => void
  onKeyDown?: (e: ReactKeyboardEvent<HTMLDivElement>) => void
  onSelect?: () => void
}

/**
 * WYSIWYG block editor — shows real bold/headings.
 * Markdown is the portable export; HTML is the fidelity store for reload.
 */
export const NoteRichEditor = forwardRef<NoteRichEditorHandle, Props>(
  function NoteRichEditor(
    {
      value,
      html,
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
    const lastHtml = useRef(html || '')
    const focused = useRef(false)

    useEffect(() => {
      const el = elRef.current
      if (!el) return
      // Don't clobber while typing
      if (focused.current && document.activeElement === el) return
      // Prefer exact HTML when it matches the current value snapshot
      if (html && html === lastHtml.current && el.innerHTML) return
      if (!html && value === lastMd.current && el.innerHTML) return
      if (html && html.trim()) {
        el.innerHTML = html
        lastHtml.current = html
        lastMd.current = value
      } else {
        el.innerHTML = markdownToEditorHtml(value)
        lastMd.current = value
        lastHtml.current = el.innerHTML
      }
      autoSize(el)
    }, [value, html])

    const emit = () => {
      const el = elRef.current
      if (!el) return
      const md = editorHtmlToMarkdown(el)
      const nextHtml = el.innerHTML
      lastMd.current = md
      lastHtml.current = nextHtml
      onChange(md, nextHtml)
      el.classList.toggle('is-empty', !md.trim())
    }

    useImperativeHandle(ref, () => ({
      focus: () => elRef.current?.focus(),
      el: () => elRef.current,
      getMarkdown: () => {
        if (!elRef.current) return lastMd.current
        return editorHtmlToMarkdown(elRef.current)
      },
      getHtml: () => {
        if (!elRef.current) return lastHtml.current
        return elRef.current.innerHTML
      },
      setMarkdown: (md, opts) => {
        const el = elRef.current
        if (!el) return
        el.innerHTML = markdownToEditorHtml(md)
        lastMd.current = md
        lastHtml.current = el.innerHTML
        onChange(md, el.innerHTML)
        autoSize(el)
        if (opts?.caretEnd) placeCaretEnd(el)
      },
      insertMarkdownAtCaret: (md) => {
        const el = elRef.current
        if (!el) return
        el.focus()
        const fragHtml = markdownToEditorHtml(md)
        const ok = document.execCommand('insertHTML', false, fragHtml)
        if (!ok) {
          const sel = window.getSelection()
          if (sel && sel.rangeCount) {
            const range = sel.getRangeAt(0)
            range.deleteContents()
            const tmp = document.createElement('div')
            tmp.innerHTML = fragHtml
            const frag = document.createDocumentFragment()
            while (tmp.firstChild) frag.appendChild(tmp.firstChild)
            range.insertNode(frag)
            range.collapse(false)
            sel.removeAllRanges()
            sel.addRange(range)
          }
        }
        emit()
        autoSize(el)
      },
      insertPlainTextAtCaret: (text) => {
        const el = elRef.current
        if (!el) return
        el.focus()
        document.execCommand('insertText', false, text)
        emit()
        autoSize(el)
      },
      syncFromDom: () => {
        emit()
        if (elRef.current) autoSize(elRef.current)
      },
      undo: () => {
        const el = elRef.current
        if (!el) return
        el.focus()
        document.execCommand('undo')
        requestAnimationFrame(() => {
          emit()
          if (elRef.current) autoSize(elRef.current)
        })
      },
      redo: () => {
        const el = elRef.current
        if (!el) return
        el.focus()
        document.execCommand('redo')
        requestAnimationFrame(() => {
          emit()
          if (elRef.current) autoSize(elRef.current)
        })
      },
      apply: (cmd, arg) => {
        const el = elRef.current
        if (!el) return
        applyEditorFormat(el, cmd, arg)
        emit()
        autoSize(el)
      },
    }))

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
  el.style.minHeight = ''
  const empty =
    el.classList.contains('is-empty') || !(el.textContent || '').trim()
  // Empty body slots stay short — inline minHeight was creating tall white gaps
  if (empty && !el.classList.contains('title')) {
    el.style.minHeight = ''
    return
  }
  const min = el.classList.contains('title') ? 40 : 28
  el.style.minHeight = `${Math.max(min, el.scrollHeight)}px`
}
