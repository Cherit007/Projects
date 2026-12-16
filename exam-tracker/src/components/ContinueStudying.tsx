import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CONTINUE_STUDYING_EVENT,
  formatMinutesLeft,
  kindLabel,
  loadContinueStudying,
  type ContinueStudyingItem,
} from '../utils/continueStudying'

function KindIcon({ kind }: { kind: ContinueStudyingItem['kind'] }) {
  const name =
    kind === 'note' ? 'edit_note' : kind === 'pdf' ? 'picture_as_pdf' : 'smart_display'
  return (
    <span className="material-symbols-outlined cont-study-ico" aria-hidden>
      {name}
    </span>
  )
}

export function ContinueStudying() {
  const [items, setItems] = useState<ContinueStudyingItem[] | null>(null)

  const refresh = useCallback(() => {
    void loadContinueStudying()
      .then(setItems)
      .catch(() => setItems([]))
  }, [])

  useEffect(() => {
    refresh()
    const onVis = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    window.addEventListener(CONTINUE_STUDYING_EVENT, refresh)
    window.addEventListener('storage', refresh)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener(CONTINUE_STUDYING_EVENT, refresh)
      window.removeEventListener('storage', refresh)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [refresh])

  if (!items || items.length === 0) return null

  const [primary, ...rest] = items
  const eta = formatMinutesLeft(primary.minutesLeft)

  return (
    <section className="cont-study" aria-label="Continue studying">
      <div className="cont-study-head">
        <h2>Continue studying</h2>
        <span className="soft-chip">{kindLabel(primary.kind)}</span>
      </div>

      <Link to={primary.href} className="cont-study-primary">
        <span className="cont-study-mark" data-kind={primary.kind}>
          <KindIcon kind={primary.kind} />
        </span>
        <span className="cont-study-copy">
          <strong>{primary.title}</strong>
          <span className="cont-study-detail">{primary.detail}</span>
          {(eta || primary.pct != null) && (
            <span className="cont-study-meta">
              {eta}
              {eta && primary.pct != null ? ' · ' : ''}
              {primary.pct != null ? `${primary.pct}%` : ''}
            </span>
          )}
          {primary.pct != null && primary.pct > 0 && (
            <span
              className="cont-study-bar"
              aria-hidden
            >
              <i style={{ width: `${Math.min(100, primary.pct)}%` }} />
            </span>
          )}
        </span>
        <span className="cont-study-go">Resume</span>
      </Link>

      {rest.length > 0 && (
        <ul className="cont-study-alts">
          {rest.map((item) => {
            const altEta = formatMinutesLeft(item.minutesLeft)
            return (
              <li key={`${item.kind}-${item.id}`}>
                <Link to={item.href} className="cont-study-alt">
                  <KindIcon kind={item.kind} />
                  <span>
                    <strong>{item.title}</strong>
                    <em>
                      {kindLabel(item.kind)}
                      {altEta ? ` · ${altEta}` : ''}
                    </em>
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
