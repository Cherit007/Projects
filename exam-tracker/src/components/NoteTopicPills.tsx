import { useEffect, useMemo, useRef, useState } from 'react'
import { AREA_LABELS, TOPICS } from '../data/topics'
import type { Topic, TopicArea } from '../data/types'

type Props = {
  value: string[]
  onChange: (ids: string[]) => void
  max?: number
  /** Prefer these topic ids at the top of the picker (e.g. video defaults). */
  suggestedIds?: string[]
}

const SHORT_AREA: Record<TopicArea, string> = {
  quant: 'Quant',
  reasoning: 'Reasoning',
  english: 'English',
  ga: 'GA',
  banking: 'Banking',
  esi: 'ESI',
  fm: 'FM',
  ard: 'ARD',
  computer: 'Computer',
  'gate-cs': 'GATE CS',
  'desc-eng': 'Desc. Eng',
  interview: 'Interview',
}

export function topicPillLabel(topic: Topic): string {
  const area = SHORT_AREA[topic.area] ?? AREA_LABELS[topic.area]
  const shortTitle = topic.title.split(/\s*[&·/|]\s*/)[0]?.trim() || topic.title
  return `${area} · ${shortTitle}`
}

/**
 * Compact syllabus topic pills for the note header.
 * Links the open note into Topics progress / workspace rollups.
 */
export function NoteTopicPills({
  value,
  onChange,
  max = 4,
  suggestedIds = [],
}: Props) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const selected = useMemo(() => new Set(value), [value])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    requestAnimationFrame(() => searchRef.current?.focus())
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const pills = useMemo(
    () =>
      value
        .map((id) => TOPICS.find((t) => t.id === id))
        .filter((t): t is Topic => Boolean(t)),
    [value],
  )

  const options = useMemo(() => {
    const query = q.trim().toLowerCase()
    const suggest = new Set(suggestedIds)
    const filtered = TOPICS.filter((t) => {
      if (!query) return true
      const hay = `${t.title} ${AREA_LABELS[t.area]} ${SHORT_AREA[t.area]} ${t.id} ${(t.subtopics ?? []).join(' ')}`
      return hay.toLowerCase().includes(query)
    })
    filtered.sort((a, b) => {
      const as = suggest.has(a.id) ? 0 : 1
      const bs = suggest.has(b.id) ? 0 : 1
      if (as !== bs) return as - bs
      if (a.area !== b.area) {
        return AREA_LABELS[a.area].localeCompare(AREA_LABELS[b.area])
      }
      return a.title.localeCompare(b.title)
    })
    return filtered.slice(0, query ? 24 : 36)
  }, [q, suggestedIds])

  const toggle = (id: string) => {
    if (selected.has(id)) {
      onChange(value.filter((x) => x !== id))
      return
    }
    if (value.length >= max) return
    onChange([...value, id])
  }

  return (
    <div
      className={`an-topic-pills${open ? ' is-open' : ''}`}
      ref={rootRef}
    >
      <div className="an-topic-pills-row" aria-label="Syllabus topics">
        {pills.length === 0 ? (
          <button
            type="button"
            className="an-topic-pill an-topic-pill-empty"
            onClick={() => setOpen((v) => !v)}
            title="Link this note to a syllabus topic"
          >
            Link syllabus topic…
          </button>
        ) : (
          pills.map((t) => (
            <button
              key={t.id}
              type="button"
              className="an-topic-pill"
              title={`${AREA_LABELS[t.area]} → ${t.title} (click to unlink)`}
              onClick={() => toggle(t.id)}
            >
              <span>{topicPillLabel(t)}</span>
              <span className="an-topic-pill-x" aria-hidden>
                ×
              </span>
            </button>
          ))
        )}
        <button
          type="button"
          className={`an-topic-pill-add${open ? ' on' : ''}`}
          aria-expanded={open}
          aria-haspopup="listbox"
          title="Add syllabus topic"
          onClick={() => setOpen((v) => !v)}
        >
          +
        </button>
      </div>

      {open && (
        <div className="an-topic-pop" role="listbox" aria-label="Pick syllabus topics">
          <input
            ref={searchRef}
            type="search"
            className="an-topic-pop-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search English · Grammar, Vocab…"
            aria-label="Search syllabus topics"
          />
          <p className="an-topic-pop-hint">
            Linked notes roll up into Topics progress
            {value.length ? ` · ${value.length}/${max}` : ''}
          </p>
          <div className="an-topic-pop-list">
            {options.map((t) => {
              const on = selected.has(t.id)
              const suggested = suggestedIds.includes(t.id)
              return (
                <button
                  key={t.id}
                  type="button"
                  role="option"
                  aria-selected={on}
                  className={`an-topic-pop-opt${on ? ' on' : ''}${
                    suggested ? ' suggested' : ''
                  }`}
                  disabled={!on && value.length >= max}
                  onClick={() => toggle(t.id)}
                >
                  <span className="an-topic-pop-area">
                    {SHORT_AREA[t.area]}
                  </span>
                  <span className="an-topic-pop-arrow" aria-hidden>
                    →
                  </span>
                  <strong>{t.title}</strong>
                </button>
              )
            })}
            {options.length === 0 && (
              <p className="an-topic-pop-empty">No topics match</p>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
