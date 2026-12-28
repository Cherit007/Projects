import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { exportProgressSnapshot } from '../hooks/useProgress'
import {
  searchItems,
  staticSearchItems,
  storedSearchItems,
  type SearchItem,
} from '../utils/globalSearch'
import { ANSWER_KEYS, type BankQuestion } from '../utils/questionBank'

function SearchDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [preview, setPreview] = useState<BankQuestion | null>(null)
  const [base] = useState(() => staticSearchItems(exportProgressSnapshot().videoLibrary))
  const [stored, setStored] = useState<SearchItem[]>([])

  useEffect(() => {
    inputRef.current?.focus()
    let live = true
    void storedSearchItems().then((items) => live && setStored(items))
    return () => {
      live = false
    }
  }, [])

  const items = useMemo(() => [...base, ...stored], [base, stored])
  const results = useMemo(() => searchItems(items, query), [items, query])
  const current = Math.min(active, Math.max(0, results.length - 1))

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const pick = (it: SearchItem) => {
    if (it.question) {
      setPreview(it.question)
      return
    }
    if (it.href) navigate(it.href)
    onClose()
  }

  return (
    <div className="gs-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="gs-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Search ExamPulse"
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            if (preview) setPreview(null)
            else onClose()
          } else if (!preview && e.key === 'ArrowDown') {
            e.preventDefault()
            setActive(Math.min(results.length - 1, current + 1))
          } else if (!preview && e.key === 'ArrowUp') {
            e.preventDefault()
            setActive(Math.max(0, current - 1))
          } else if (!preview && e.key === 'Enter' && results[current]) {
            e.preventDefault()
            pick(results[current]!)
          }
        }}
      >
        <input
          ref={inputRef}
          className="gs-input"
          type="search"
          placeholder="Search exams, topics, notes, videos, PDFs, questions"
          aria-label="Search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
            setPreview(null)
          }}
        />
        {preview ? (
          <div className="gs-preview">
            <p className="gs-stem">{preview.stem}</p>
            <ul>
              {ANSWER_KEYS.filter((k) => preview.options?.[k]).map((k) => (
                <li key={k} className={k === preview.answerKey ? 'ok' : undefined}>
                  {k}. {preview.options?.[k]}
                </li>
              ))}
            </ul>
            <p>
              Answer: <strong>{preview.answerKey}</strong>
              {preview.explanation ? ` · ${preview.explanation}` : ''}
            </p>
            <div className="gs-preview-actions">
              <button
                type="button"
                className="ghost"
                onClick={() => {
                  setPreview(null)
                  inputRef.current?.focus()
                }}
              >
                Back
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  navigate(`/practice?topic=${encodeURIComponent(preview.topicId)}`)
                  onClose()
                }}
              >
                Practice this topic
              </button>
            </div>
          </div>
        ) : (
          <div className="gs-results" ref={listRef} role="listbox" aria-label="Results">
            {!query.trim() && <p className="gs-empty">Type to search everything on this device.</p>}
            {query.trim() && !results.length && <p className="gs-empty">No matches.</p>}
            {results.map((it, i) => (
              <div key={it.id}>
                {(i === 0 || results[i - 1]!.group !== it.group) && (
                  <p className="gs-group">{it.group}</p>
                )}
                <button
                  type="button"
                  role="option"
                  aria-selected={i === current}
                  className="gs-item"
                  onMouseMove={() => setActive(i)}
                  onClick={() => pick(it)}
                >
                  <strong>{it.title}</strong>
                  {it.detail && <span>{it.detail}</span>}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

export function GlobalSearch() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const inExam = pathname.startsWith('/practice/exam/')

  useEffect(() => {
    if (inExam) return
    const onKey = (e: KeyboardEvent) => {
      // The notes editor claims Cmd/Ctrl+K for links and prevents default.
      if (e.defaultPrevented || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return
      e.preventDefault()
      setOpen((v) => !v)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [inExam])

  return (
    <>
      <button
        type="button"
        className="qs-launch gs-launch"
        title="Search (⌘K)"
        aria-label="Search"
        onClick={() => setOpen(true)}
      >
        <span aria-hidden>⌕</span>
        <kbd>⌘K</kbd>
      </button>
      {open && createPortal(<SearchDialog onClose={() => setOpen(false)} />, document.body)}
    </>
  )
}
