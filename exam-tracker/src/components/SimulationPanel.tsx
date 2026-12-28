import { useMemo } from 'react'
import {
  formatMarks,
  missingSections,
  SIMULATION_TEMPLATES,
  type SimulationTemplate,
} from '../utils/examSimulation'
import type { BankQuestion } from '../utils/questionBank'

export function SimulationPanel({
  questions,
  busy,
  onStart,
}: {
  questions: BankQuestion[]
  busy: boolean
  onStart: (t: SimulationTemplate) => void
}) {
  const rows = useMemo(
    () => SIMULATION_TEMPLATES.map((t) => ({ t, missing: missingSections(t, questions) })),
    [questions],
  )
  return (
    <section className="pb-panel pi-panel" aria-label="Exam simulations">
      <h2>Exam simulations</h2>
      <p className="pi-muted">
        Each section has its own timer and closes when time runs out.
      </p>
      <ul className="pi-sim-list">
        {rows.map(({ t, missing }) => {
          const total = t.sections.reduce((n, s) => n + s.count, 0)
          const mins = t.sections.reduce((n, s) => n + s.minutes, 0)
          const first = t.sections[0]!
          return (
            <li key={t.id}>
              <div>
                <strong>{t.title}</strong>
                <span className="pi-muted">
                  {total} Qs · {mins} min · {t.sections.length}{' '}
                  {t.sections.length === 1 ? 'section' : 'sections'}
                  {t.sections.length === 1 &&
                    ` · +${formatMarks(first.marksCorrect)} / −${formatMarks(first.marksWrong)}`}
                </span>
                {missing.length > 0 && (
                  <span className="pi-muted">
                    Needs more questions:{' '}
                    {missing.map((m) => `${m.name} ${m.have}/${m.need}`).join(', ')}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="pb-btn primary"
                disabled={busy || missing.length > 0}
                onClick={() => onStart(t)}
              >
                Start
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
