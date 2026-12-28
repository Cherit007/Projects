import { useMemo } from 'react'
import { TOPICS } from '../data/topics'
import {
  MISTAKE_REASONS,
  paceBuckets,
  practiceInsights,
  slowTopicIds,
} from '../utils/practiceInsights'
import { formatClock, type BankQuestion, type PracticeAttempt } from '../utils/questionBank'

const TOPIC_TITLE = new Map(TOPICS.map((t) => [t.id, t.title]))

export function PaceSummary({
  attempt,
  questions,
}: {
  attempt: PracticeAttempt
  questions: BankQuestion[]
}) {
  const b = useMemo(() => paceBuckets(attempt, questions), [attempt, questions])
  const cells: Array<[string, number, string]> = [
    ['Fast & right', b.fastRight, 'ok'],
    ['Slow & right', b.slowRight, 'warn'],
    ['Rushed mistake', b.rushedWrong, 'bad'],
    ['Slow mistake', b.slowWrong, 'bad'],
  ]
  return (
    <section className="pi-pace" aria-label="Speed and accuracy">
      <h3>Speed &amp; accuracy</h3>
      <p className="pi-muted">Target pace {formatClock(b.targetMs)} per question.</p>
      <div className="pi-pace-grid">
        {cells.map(([label, n, tone]) => (
          <div key={label} className={`pi-pace-cell ${tone}`}>
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </section>
  )
}

export function PracticeInsightsPanel({
  attempts,
  questions,
  busy,
  onDrill,
}: {
  attempts: PracticeAttempt[]
  questions: BankQuestion[]
  busy: boolean
  onDrill: (topicIds: string[]) => void
}) {
  const { topics, trend, reasons } = useMemo(
    () => practiceInsights(attempts, questions),
    [attempts, questions],
  )
  const slow = slowTopicIds(topics)
  const tagged = reasons.concept + reasons.silly + reasons.time

  if (!trend.length) {
    return (
      <section className="pb-panel pi-panel" aria-label="Practice analysis">
        <h2>Speed &amp; accuracy</h2>
        <p className="pi-muted">Finish a drill to see your speed and accuracy by topic.</p>
      </section>
    )
  }

  return (
    <section className="pb-panel pi-panel" aria-label="Practice analysis">
      <div className="pi-head">
        <h2>Speed &amp; accuracy</h2>
        <button
          type="button"
          className="pb-btn soft"
          disabled={busy || !slow.length}
          title={slow.length ? undefined : 'No topic is slower than its target pace yet'}
          onClick={() => onDrill(slow)}
        >
          Drill slow topics
        </button>
      </div>

      <h3>Recent accuracy</h3>
      <ol className="pi-trend">
        {trend.map((t) => (
          <li key={t.id} title={`${t.title} · ${t.accuracy}% · ${formatClock(t.avgMs)}/Q`}>
            <span className="pi-trend-bar" style={{ height: `${Math.max(4, t.accuracy)}%` }} />
            <em>{t.accuracy}%</em>
          </li>
        ))}
      </ol>

      {tagged > 0 && (
        <p className="pi-muted">
          Mistakes tagged:{' '}
          {MISTAKE_REASONS.map(([k, label]) => `${label} ${reasons[k]}`).join(' · ')}
        </p>
      )}

      <div className="pi-table-wrap">
        <table className="pi-table">
          <thead>
            <tr>
              <th>Topic</th>
              <th>Qs</th>
              <th>Accuracy</th>
              <th>Avg time</th>
              <th>Pace</th>
              <th>Skipped</th>
            </tr>
          </thead>
          <tbody>
            {topics.map((t) => (
              <tr key={t.topicId}>
                <td>{TOPIC_TITLE.get(t.topicId) ?? t.topicId}</td>
                <td>{t.seen}</td>
                <td>{t.correct + t.wrong ? `${t.accuracy}%` : '—'}</td>
                <td>{t.correct + t.wrong ? formatClock(t.avgMs) : '—'}</td>
                <td className={t.paceRatio > 1 ? 'pi-slow' : undefined}>
                  {t.paceRatio ? `${t.paceRatio.toFixed(1)}×` : '—'}
                </td>
                <td>{t.skipRate}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pi-muted">Pace above 1.0× means slower than the test's target time.</p>
    </section>
  )
}
