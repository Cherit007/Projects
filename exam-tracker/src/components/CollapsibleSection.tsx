import { useId, useState, type ReactNode } from 'react'

/** Foldable H1/H2 outline block — chevron left of heading, soft expand. */
export function CollapsibleSection({
  title,
  level,
  defaultOpen = true,
  children,
  tape = false,
}: {
  title: ReactNode
  level: 1 | 2
  defaultOpen?: boolean
  children: ReactNode
  tape?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const panelId = useId()
  return (
    <section
      className={`an-fold an-fold-h${level}${open ? ' is-open' : ' is-closed'}${
        tape ? ' an-fold-tape' : ''
      }`}
    >
      <button
        type="button"
        className="an-fold-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="an-fold-chevron" aria-hidden>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
            <path
              d="M6 9.5 12 15.5 18 9.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <span className={`an-fold-title an-rich-h an-rich-h${level}`}>
          {title}
        </span>
      </button>
      <div
        id={panelId}
        className="an-fold-body"
        hidden={!open}
        aria-hidden={!open}
      >
        {children}
      </div>
    </section>
  )
}
