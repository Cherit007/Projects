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

    const emit = () => {
      const el = elRef.current
      if (!el) return
      const md = editorHtmlToMarkdown(el)
      lastMd.current = md
      onChange(md)
      el.classList.toggle('is-empty', !md.trim())
    }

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
      insertMarkdownAtCaret: (md) => {
        const el = elRef.current
        if (!el) return
        el.focus()
        const html = markdownToEditorHtml(md)
        // insertHTML places content at the live selection and stays on the
        // browser undo stack (unlike replacing innerHTML).
        const ok = document.execCommand('insertHTML', false, html)
        if (!ok) {
          // Fallback: splice into markdown at plain-caret index
          const sel = window.getSelection()
          if (sel && sel.rangeCount) {
            const range = sel.getRangeAt(0)
            range.deleteContents()
            const tmp = document.createElement('div')
            tmp.innerHTML = html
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
        // Undo mutates DOM without an input event in some browsers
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
  el.style.minHeight = '0'
  const empty =
    el.classList.contains('is-empty') || !(el.textContent || '').trim()
  // Empty notes fields stay short so they don't read as gaps above screenshots
  const min = el.classList.contains('title') ? 44 : empty ? 28 : 48
  el.style.minHeight = `${Math.max(min, el.scrollHeight)}px`
}
