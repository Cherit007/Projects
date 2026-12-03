import { useEffect, useRef, useState } from 'react'
import { tidyShorthand } from '../utils/tidyShorthand'

type Props = {
  open: boolean
  onClose?: () => void
  /** Apply tidy markdown into the active note editor */
  onApply: (markdown: string, meta: { primaryTerm?: string; mnemonicHint?: string }) => void
  seed?: string
}

/** Quick lecture capture pad — messy in, tidy markdown out (exact words kept). */
export function TidyShorthandBox({ open, onClose, onApply, seed = '' }: Props) {
  const [raw, setRaw] = useState(seed)
  const [flash, setFlash] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (!open) return
    if (seed && !raw.trim()) setRaw(seed)
    const t = window.setTimeout(() => inputRef.current?.focus(), 40)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- focus when opened
  }, [open])

  if (!open) return null

  const runTidy = () => {
    const text = raw.trim()
    if (!text) return
    const result = tidyShorthand(text)
    onApply(result.markdown, {
      primaryTerm: result.primaryTerm,
      mnemonicHint: result.mnemonicHint,
    })
    setFlash('Tidied into note')
    window.setTimeout(() => setFlash(''), 1400)
  }

  return (
    <section className="an-shorthand" aria-label="Quick shorthand">
      <header className="an-shorthand-head">
        <span className="an-shorthand-label">Quick shorthand</span>
        <div className="an-shorthand-actions">
          <button
            type="button"
            className="an-shorthand-tidy"
            disabled={!raw.trim()}
            onClick={runTidy}
            title="Format into heading, bold terms, and comparison list"
          >
            <span className="material-symbols-outlined" aria-hidden>
              auto_fix
            </span>
            Tidy
          </button>
          {onClose ? (
            <button
              type="button"
              className="an-shorthand-close"
              aria-label="Hide shorthand"
              onClick={onClose}
            >
              ×
            </button>
          ) : null}
        </div>
      </header>
      <textarea
        ref={inputRef}
        className="an-shorthand-input"
        rows={2}
        spellCheck={false}
        placeholder="friable = weak, flimsy // opp: ductile"
        value={raw}
        onChange={(e) => setRaw(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault()
            runTidy()
          }
        }}
      />
      {flash ? <p className="an-shorthand-flash">{flash}</p> : null}
    </section>
  )
}
