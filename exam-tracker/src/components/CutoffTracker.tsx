import { useState } from 'react'
import { Link } from 'react-router-dom'
import { EXAM_BY_ID } from '../data/exams'
import { useProgress } from '../hooks/useProgress'
import {
  CUTOFF_STAGES,
  cutoffGap,
  resolveCutoff,
  type CutoffGap,
  type CutoffStage,
  type CutoffTarget,
} from '../utils/cutoffGap'

function gapText(g: CutoffGap): string {
  if (g.gap > 0) return `${g.gap} marks to go`
  if (g.gap < 0) return `${Math.abs(g.gap)} marks above cutoff`
  return 'Right at the cutoff'
}

function TrendChart({ gap, target }: { gap: CutoffGap; target: CutoffTarget }) {
  const w = 320
  const h = 110
  const pad = 10
  const y = (v: number) =>
    h - pad - (Math.max(0, Math.min(v, target.maxScore)) / target.maxScore) * (h - 2 * pad)
  const x = (i: number) =>
    gap.points.length === 1
      ? w / 2
      : pad + (i / (gap.points.length - 1)) * (w - 2 * pad)
  return (
    <svg
      className="ct-chart"
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={`Mock trend against a cutoff of ${target.score}`}
    >
      <line x1={0} x2={w} y1={y(target.score)} y2={y(target.score)} className="ct-line" />
      <polyline
        points={gap.points.map((p, i) => `${x(i)},${y(p.score)}`).join(' ')}
        className="ct-trend"
      />
      {gap.points.map((p, i) => (
        <circle key={p.id} cx={x(i)} cy={y(p.score)} r={3.5} className="ct-dot">
          <title>{`${p.date}: ${p.score}`}</title>
        </circle>
      ))}
    </svg>
  )
}

function StageRow({ examId, stage, label }: { examId: string; stage: CutoffStage; label: string }) {
  const { mockScores, cutoffTargets, setCutoffTarget } = useProgress()
  const exam = EXAM_BY_ID[examId]
  const target = resolveCutoff(examId, stage, exam?.obcCutoff ?? '', cutoffTargets)
  const [editing, setEditing] = useState(false)
  const [score, setScore] = useState('')
  const [max, setMax] = useState('')
  const gap = target ? cutoffGap(mockScores, examId, stage, target) : null

  const open = () => {
    setScore(target ? String(target.score) : '')
    setMax(String(target?.maxScore ?? 100))
    setEditing(true)
  }
  const valid = Number(max) > 0 && score !== '' && Number(score) >= 0 && Number(score) <= Number(max)

  return (
    <div className="ct-row">
      <div className="ct-row-head">
        <strong>{label}</strong>
        {target && (
          <span className="pi-muted">
            Cutoff {target.score}/{target.maxScore}
          </span>
        )}
        {!editing && (
          <button type="button" className="ghost" onClick={open}>
            {target ? 'Edit' : 'Set cutoff'}
          </button>
        )}
      </div>
      {editing && (
        <form
          className="ct-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (!valid) return
            setCutoffTarget(examId, stage, Number(score), Number(max))
            setEditing(false)
          }}
        >
          <label>
            Cutoff
            <input type="number" step="0.01" min={0} value={score} onChange={(e) => setScore(e.target.value)} />
          </label>
          <label>
            Out of
            <input type="number" step="1" min={1} value={max} onChange={(e) => setMax(e.target.value)} />
          </label>
          <button type="submit" className="btn primary" disabled={!valid}>
            Save
          </button>
          <button type="button" className="ghost" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      )}
      {target && gap && (
        <>
          <p className={`ct-gap ${gap.gap > 0 ? 'behind' : 'ahead'}`}>
            {gapText(gap)}
            <span className="pi-muted"> · recent average {gap.average}</span>
          </p>
          <TrendChart gap={gap} target={target} />
        </>
      )}
      {target && !gap && (
        <p className="pi-muted">Log a {stage} mock to see your gap.</p>
      )}
    </div>
  )
}

export function CutoffTracker({ examId }: { examId: string }) {
  return (
    <div className="ct-tracker">
      {CUTOFF_STAGES.map(([stage, label]) => (
        <StageRow key={`${examId}:${stage}`} examId={examId} stage={stage} label={label} />
      ))}
    </div>
  )
}

export function CutoffSummary() {
  const { starred, mockScores, cutoffTargets } = useProgress()
  const rows = starred.flatMap((id) => {
    const exam = EXAM_BY_ID[id]
    if (!exam) return []
    return CUTOFF_STAGES.flatMap(([stage]) => {
      const target = resolveCutoff(id, stage, exam.obcCutoff, cutoffTargets)
      const gap = target && cutoffGap(mockScores, id, stage, target)
      return gap ? [{ id, name: exam.shortName, stage, gap }] : []
    })
  })
  if (!rows.length) return null
  return (
    <section className="ct-summary" aria-label="Cutoff gap">
      <h2>Cutoff gap</h2>
      <ul>
        {rows.map((r) => (
          <li key={`${r.id}:${r.stage}`}>
            <Link to={`/exam/${r.id}`}>
              {r.name} · {r.stage}
            </Link>
            <span className={`ct-gap ${r.gap.gap > 0 ? 'behind' : 'ahead'}`}>{gapText(r.gap)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
