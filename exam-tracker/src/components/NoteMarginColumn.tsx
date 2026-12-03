import { useEffect, useState } from 'react'

export type NoteMarginData = {
  mnemonic: string
  meaning: string
  meaningLabel: string
}

type Props = {
  open: boolean
  value: NoteMarginData
  onChange: (next: NoteMarginData) => void
  readOnly?: boolean
}

const DEFAULT_LABEL = 'Hindi Meaning'

/** Textbook-style right margin for mnemonics & translations. */
export function NoteMarginColumn({
  open,
  value,
  onChange,
  readOnly = false,
}: Props) {
  const [mnemonic, setMnemonic] = useState(value.mnemonic)
  const [meaning, setMeaning] = useState(value.meaning)
  const [meaningLabel, setMeaningLabel] = useState(
    value.meaningLabel || DEFAULT_LABEL,
  )

  useEffect(() => {
    setMnemonic(value.mnemonic)
    setMeaning(value.meaning)
    setMeaningLabel(value.meaningLabel || DEFAULT_LABEL)
  }, [value.mnemonic, value.meaning, value.meaningLabel])

  if (!open) return null

  const commit = (patch: Partial<NoteMarginData>) => {
    const next = {
      mnemonic,
      meaning,
      meaningLabel: meaningLabel || DEFAULT_LABEL,
      ...patch,
    }
    onChange(next)
  }

  return (
    <aside className="an-margin" aria-label="Margin notes">
      <header className="an-margin-head">
        <span className="material-symbols-outlined" aria-hidden>
          sticky_note_2
        </span>
        <strong>Margin notes</strong>
      </header>

      <article className="an-margin-card an-margin-card--mnemonic">
        <h4>Mnemonic</h4>
        {readOnly ? (
          <p>{mnemonic.trim() || '—'}</p>
        ) : (
          <textarea
            className="an-margin-input"
            rows={3}
            placeholder='"Fry-able" = crumbles easily when fried.'
            value={mnemonic}
            onChange={(e) => setMnemonic(e.target.value)}
            onBlur={() => commit({ mnemonic })}
          />
        )}
      </article>

      <article className="an-margin-card an-margin-card--meaning">
        <div className="an-margin-card-title-row">
          {readOnly ? (
            <h4>{meaningLabel || DEFAULT_LABEL}</h4>
          ) : (
            <input
              className="an-margin-label-input"
              value={meaningLabel}
              onChange={(e) => setMeaningLabel(e.target.value)}
              onBlur={() =>
                commit({ meaningLabel: meaningLabel || DEFAULT_LABEL })
              }
              aria-label="Meaning card title"
            />
          )}
        </div>
        {readOnly ? (
          <p>{meaning.trim() || '—'}</p>
        ) : (
          <textarea
            className="an-margin-input"
            rows={3}
            placeholder="Friable = भंगुर / नाज़ुक"
            value={meaning}
            onChange={(e) => setMeaning(e.target.value)}
            onBlur={() => commit({ meaning })}
          />
        )}
      </article>
    </aside>
  )
}

export const emptyMarginData = (): NoteMarginData => ({
  mnemonic: '',
  meaning: '',
  meaningLabel: DEFAULT_LABEL,
})
