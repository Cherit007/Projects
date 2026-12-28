import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AiExplain } from '../components/AiExplain'
import { PaceSummary } from '../components/PracticeInsightsPanel'
import { useProgress } from '../hooks/useProgress'
import {
  catchUpSections,
  formatMarks,
  openSection,
  sectionResults,
} from '../utils/examSimulation'
import { MISTAKE_REASONS } from '../utils/practiceInsights'
import { todayIso } from '../utils/spacedRepetition'
import { useQuestionBank } from '../hooks/useQuestionBank'
import {
  ANSWER_KEYS,
  emptyAttemptState,
  formatClock,
  scoreAttempt,
  type AnswerKey,
  type BankQuestion,
  type PracticeAttempt,
  type QuestionAttemptState,
} from '../utils/questionBank'

type Mode = 'loading' | 'instructions' | 'exam' | 'result' | 'review' | 'missing'

export function PracticeExamPage() {
  const { attemptId = '' } = useParams()
  const navigate = useNavigate()
  const { loadAttemptBundle, saveAttempt } = useQuestionBank()
  const { bumpRevisions, addMock } = useProgress()

  const [mode, setMode] = useState<Mode>('loading')
  const [attempt, setAttempt] = useState<PracticeAttempt | null>(null)
  const [questions, setQuestions] = useState<BankQuestion[]>([])
  const [index, setIndex] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const [confirmSubmit, setConfirmSubmit] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(true)

  const tickRef = useRef<number | null>(null)
  const lastTickRef = useRef<number>(Date.now())
  const indexRef = useRef(0)
  const attemptRef = useRef<PracticeAttempt | null>(null)
  const savingRef = useRef(false)

  indexRef.current = index
  attemptRef.current = attempt

  const qMap = useMemo(() => {
    const m = new Map<string, BankQuestion>()
    for (const q of questions) m.set(q.id, q)
    return m
  }, [questions])

  const currentId = attempt?.questionIds[index] ?? null
  const currentQ = currentId ? qMap.get(currentId) ?? null : null
  const currentState: QuestionAttemptState =
    (currentId && attempt?.answers[currentId]) || emptyAttemptState()

  const sim = attempt?.simulation
  const activeSection = sim?.sections[sim.active]
  const deadline = sim?.sectionEndsAt ?? attempt?.endsAt
  const remainingMs = deadline
    ? Math.max(0, new Date(deadline).getTime() - now)
    : 0

  const load = useCallback(async () => {
    if (!attemptId) {
      setMode('missing')
      return
    }
    const bundle = await loadAttemptBundle(attemptId)
    if (!bundle) {
      setMode('missing')
      return
    }
    setAttempt(bundle.attempt)
    setQuestions(bundle.questions)
    const loadedSim = bundle.attempt.simulation
    if (bundle.attempt.status === 'submitted') {
      setMode('result')
    } else if (loadedSim) {
      if (!loadedSim.sectionEndsAt) {
        setMode('instructions')
        return
      }
      const caught = catchUpSections(bundle.attempt)
      if (!caught) {
        const done: PracticeAttempt = {
          ...bundle.attempt,
          status: 'submitted',
          submittedAt: new Date().toISOString(),
        }
        setAttempt(done)
        await saveAttempt(done)
        setMode('result')
        return
      }
      if (caught !== bundle.attempt) {
        setAttempt(caught)
        await saveAttempt(caught)
      }
      const s = caught.simulation!.sections[caught.simulation!.active]!
      setIndex(s.start)
      setMode('exam')
    } else {
      // Fresh or resume → instructions first if not visited any
      const anyVisited = Object.values(bundle.attempt.answers).some(
        (a) => a?.visited || a?.choice,
      )
      if (anyVisited) {
        const firstOpen = bundle.attempt.questionIds.findIndex((id) => {
          const st = bundle.attempt.answers[id]
          return !st?.choice
        })
        setIndex(firstOpen >= 0 ? firstOpen : 0)
        setMode('exam')
      } else {
        setMode('instructions')
      }
    }
  }, [attemptId, loadAttemptBundle, saveAttempt])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    document.documentElement.classList.add('practice-exam-active')
    document.title = attempt?.topicTitle
      ? `${attempt.topicTitle} · ExamPulse`
      : 'ExamPulse drill'
    return () => {
      document.documentElement.classList.remove('practice-exam-active')
      document.title = 'ExamPulse'
    }
  }, [attempt?.topicTitle])

  const persist = useCallback(
    async (next: PracticeAttempt) => {
      attemptRef.current = next
      setAttempt(next)
      if (savingRef.current) return
      savingRef.current = true
      try {
        await saveAttempt(next)
      } finally {
        savingRef.current = false
      }
    },
    [saveAttempt],
  )

  const patchCurrent = useCallback(
    (patch: Partial<QuestionAttemptState>, opts?: { go?: number }) => {
      const cur = attemptRef.current
      const qid = cur?.questionIds[indexRef.current]
      if (!cur || !qid) return
      const prev = cur.answers[qid] ?? emptyAttemptState()
      const next: PracticeAttempt = {
        ...cur,
        answers: {
          ...cur.answers,
          [qid]: { ...prev, visited: true, ...patch },
        },
      }
      void persist(next)
      if (opts?.go != null) {
        setIndex(
          Math.max(0, Math.min(cur.questionIds.length - 1, opts.go)),
        )
      }
    },
    [persist],
  )

  useEffect(() => {
    if (mode !== 'exam' || !attempt) return
    lastTickRef.current = Date.now()
    let sinceSave = 0
    tickRef.current = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      const delta = t - lastTickRef.current
      lastTickRef.current = t
      if (document.visibilityState !== 'visible') return
      if (delta <= 0 || delta > 5000) return
      const cur = attemptRef.current
      const qid = cur?.questionIds[indexRef.current]
      if (!cur || !qid || cur.status !== 'in_progress') return
      const prev = cur.answers[qid] ?? emptyAttemptState()
      const next: PracticeAttempt = {
        ...cur,
        answers: {
          ...cur.answers,
          [qid]: {
            ...prev,
            visited: true,
            timeSpentMs: prev.timeSpentMs + delta,
          },
        },
      }
      attemptRef.current = next
      setAttempt(next)
      sinceSave += delta
      if (sinceSave >= 3000) {
        sinceSave = 0
        void saveAttempt(next)
      }
    }, 500)
    return () => {
      if (tickRef.current) window.clearInterval(tickRef.current)
      const cur = attemptRef.current
      if (cur) void saveAttempt(cur)
    }
  }, [mode, attempt?.id, index, saveAttempt])

  const submit = useCallback(async () => {
    const cur = attemptRef.current
    if (!cur) return
    const next: PracticeAttempt = {
      ...cur,
      status: 'submitted',
      submittedAt: new Date().toISOString(),
    }
    if (cur.status === 'submitted') return
    attemptRef.current = next
    setAttempt(next)
    await saveAttempt(next)
    const missed = questions
      .filter((q) => {
        const c = next.answers[q.id]?.choice
        return c != null && c !== q.answerKey
      })
      .map((q) => q.topicId)
    bumpRevisions(missed)
    setConfirmSubmit(false)
    setMode('result')
  }, [saveAttempt, questions, bumpRevisions])

  const advanceSection = useCallback(
    async (next: PracticeAttempt | null) => {
      if (!next?.simulation) {
        await submit()
        return
      }
      attemptRef.current = next
      setAttempt(next)
      setConfirmSubmit(false)
      setNow(Date.now())
      setIndex(next.simulation.sections[next.simulation.active]!.start)
      await saveAttempt(next)
    },
    [saveAttempt, submit],
  )

  useEffect(() => {
    if (mode !== 'exam' || !attempt) return
    if (remainingMs > 0) return
    if (attempt.simulation) {
      const next = catchUpSections(attempt)
      if (next !== attempt) void advanceSection(next)
      return
    }
    void submit()
  }, [mode, attempt, remainingMs, submit, advanceSection])

  const saveReviewEdit = (next: PracticeAttempt) => {
    const stamped = { ...next, updatedAt: new Date().toISOString() }
    attemptRef.current = stamped
    setAttempt(stamped)
    void saveAttempt(stamped)
  }

  const score = useMemo(() => {
    if (!attempt || attempt.status !== 'submitted') return null
    return scoreAttempt(attempt, questions)
  }, [attempt, questions])

  const startExam = () => {
    const pending = attemptRef.current
    if (pending?.simulation) {
      const simNow = pending.simulation
      if (simNow.sectionEndsAt) {
        setIndex(simNow.sections[simNow.active]!.start)
        setMode('exam')
        return
      }
      const started = openSection(pending, 0)
      attemptRef.current = started
      setAttempt(started)
      setNow(Date.now())
      setIndex(0)
      setMode('exam')
      void saveAttempt(started)
      return
    }
    setIndex(0)
    setMode('exam')
    const cur = attemptRef.current
    if (!cur) return
    const qid = cur.questionIds[0]
    if (!qid) return
    const prev = cur.answers[qid] ?? emptyAttemptState()
    void persist({
      ...cur,
      answers: {
        ...cur.answers,
        [qid]: { ...prev, visited: true },
      },
    })
  }

  if (mode === 'loading') {
    return (
      <div className="ob-shell">
        <p className="lede">Opening exam window…</p>
      </div>
    )
  }

  if (mode === 'missing' || !attempt) {
    return (
      <div className="ob-shell">
        <p className="lede">Attempt not found.</p>
        <Link className="btn primary" to="/practice">
          Back to practice bank
        </Link>
      </div>
    )
  }

  const total = attempt.questionIds.length
  const answered = attempt.questionIds.filter(
    (id) => attempt.answers[id]?.choice != null,
  ).length
  const marked = attempt.questionIds.filter(
    (id) => attempt.answers[id]?.markedForReview,
  ).length
  const notVisited = attempt.questionIds.filter(
    (id) => !attempt.answers[id]?.visited && !attempt.answers[id]?.choice,
  ).length
  const notAnswered = total - answered

  if (mode === 'instructions') {
    return (
      <div className="ob-shell ob-instructions">
        <header className="ob-header">
          <strong>{attempt.topicTitle}</strong>
          <span className="ob-brand">ExamPulse</span>
        </header>
        <div className="ob-instr-layout">
          <main className="ob-instr-main">
            <h1>Please read the following instructions carefully</h1>
            <p>
              Total Number of Questions: <strong>{total}</strong>
              <br />
              Total Time Available:{' '}
              <strong>
                {Math.round(attempt.config.durationSec / 60)} Mins
              </strong>
            </p>
            <table className="ob-instr-table">
              <thead>
                <tr>
                  <th>Section #</th>
                  <th>Section Name</th>
                  <th>Questions</th>
                  <th>Max Score</th>
                  <th>+ve</th>
                  <th>−ve</th>
                </tr>
              </thead>
              <tbody>
                {sim ? (
                  sim.sections.map((s, i) => (
                    <tr key={s.name}>
                      <td>{i + 1}</td>
                      <td>
                        {s.name} · {s.durationSec / 60} min
                      </td>
                      <td>{s.count}</td>
                      <td>{formatMarks(s.count * s.marksCorrect)}</td>
                      <td>{formatMarks(s.marksCorrect)}</td>
                      <td>{formatMarks(s.marksWrong)}</td>
                    </tr>
                  ))
                ) : (
                <tr>
                  <td>1</td>
                  <td>Sectional</td>
                  <td>{total}</td>
                  <td>{total * attempt.config.marksCorrect}</td>
                  <td>{attempt.config.marksCorrect}</td>
                  <td>{attempt.config.marksWrong}</td>
                </tr>
                )}
              </tbody>
            </table>

            <h2>Question status legend</h2>
            <ul className="ob-legend-list">
              <li>
                <i className="ob-leg grey" /> Not visited
              </li>
              <li>
                <i className="ob-leg orange" /> Not answered
              </li>
              <li>
                <i className="ob-leg green" /> Answered
              </li>
              <li>
                <i className="ob-leg purple" /> Marked for review
              </li>
              <li>
                <i className="ob-leg purple-check" /> Answered &amp; marked
              </li>
            </ul>

            <ol className="ob-instr-steps">
              {sim ? (
                <li>
                  Each section has its own timer. When a section ends, the next
                  one opens and you can't go back.
                </li>
              ) : (
                <>
              <li>
                Total of {Math.round(attempt.config.durationSec / 60)} mins
                duration will be given to attempt all the questions.
              </li>
              <li>
                Each correct answer awards {attempt.config.marksCorrect} mark
                {attempt.config.marksCorrect === 1 ? '' : 's'}; wrong answers
                deduct {attempt.config.marksWrong}.
              </li>
                </>
              )}
              <li>
                Use <em>Mark for Review &amp; Next</em> to flag a question and
                move on. You can return via the palette.
              </li>
              <li>English only — Hindi text from books is not shown.</li>
            </ol>
          </main>
          <aside className="ob-instr-side">
            <div className="ob-photo-ph" aria-hidden="true" />
            <p>Your photo appears here</p>
          </aside>
        </div>
        <footer className="ob-instr-foot">
          <label>
            Language
            <select defaultValue="en" aria-label="Language">
              <option value="en">English</option>
            </select>
          </label>
          <button type="button" className="ob-start-btn" onClick={startExam}>
            {sim
              ? sim.sectionEndsAt
                ? 'Resume test'
                : 'Start exam simulation'
              : 'Start Test in Sectional Tests Interface'}
          </button>
        </footer>
      </div>
    )
  }

  if (mode === 'result' && score) {
    const sections = sectionResults(attempt, score)
    const saveMock = () => {
      if (!sim || attempt.mockSaved) return
      addMock({
        examId: sim.examId,
        source: 'ExamPulse',
        score: score.marks,
        maxScore: score.maxMarks,
        date: todayIso(),
        note: attempt.topicTitle,
        stage: sim.stage,
        sections: Object.fromEntries(sections.map((s) => [s.key, s.accuracy])),
      })
      saveReviewEdit({ ...attempt, mockSaved: true })
    }
    return (
      <div className="ob-shell ob-result">
        <header className="ob-header">
          <strong>{attempt.topicTitle}</strong>
          <span className="ob-brand">ExamPulse</span>
        </header>
        <div className="ob-result-body">
          <h1>Drill complete</h1>
          <p className="lede">
            {score.marks} / {score.maxMarks} · {score.accuracy}% accuracy
          </p>
          <div className="pex-stat-grid">
            <div>
              <em>Correct</em>
              <strong>{score.correct}</strong>
            </div>
            <div>
              <em>Wrong</em>
              <strong>{score.wrong}</strong>
            </div>
            <div>
              <em>Skipped</em>
              <strong>{score.skipped}</strong>
            </div>
            <div>
              <em>Marked</em>
              <strong>{score.marked}</strong>
            </div>
          </div>
          {sections.length > 0 && (
            <div className="pi-table-wrap">
              <table className="pi-table">
                <thead>
                  <tr>
                    <th>Section</th>
                    <th>Score</th>
                    <th>Right</th>
                    <th>Wrong</th>
                    <th>Skipped</th>
                  </tr>
                </thead>
                <tbody>
                  {sections.map((s) => (
                    <tr key={s.name}>
                      <td>{s.name}</td>
                      <td>
                        {s.marks}/{s.maxMarks}
                      </td>
                      <td>{s.correct}</td>
                      <td>{s.wrong}</td>
                      <td>{s.skipped}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <PaceSummary attempt={attempt} questions={questions} />
          {score.wrong > 0 && (
            <p className="pi-muted">
              {score.wrong} wrong answer{score.wrong === 1 ? '' : 's'} will be due
              for review tomorrow. Tag the reason for each in Review solutions.
            </p>
          )}
          <div className="pex-result-actions">
            {sim && (
              <button
                type="button"
                className="btn ghost-btn"
                disabled={attempt.mockSaved}
                onClick={saveMock}
              >
                {attempt.mockSaved ? 'Saved to mock history' : 'Save to mock history'}
              </button>
            )}
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setIndex(0)
                setMode('review')
              }}
            >
              Review solutions
            </button>
            <button
              type="button"
              className="btn ghost-btn"
              onClick={() => {
                if (window.opener) window.close()
                else navigate('/practice')
              }}
            >
              Close window
            </button>
          </div>
        </div>
      </div>
    )
  }

  const isReview = mode === 'review'
  const reviewRow =
    isReview && currentId && score
      ? score.perQuestion.find((p) => p.questionId === currentId)
      : null

  const sectionEnd = activeSection ? activeSection.start + activeSection.count - 1 : total - 1
  const hasNextSection = Boolean(sim && sim.active < sim.sections.length - 1)
  const finishLabel = hasNextSection ? 'Finish section' : 'Submit'

  const saveAndNext = () => {
    if (index >= sectionEnd) {
      setConfirmSubmit(true)
      return
    }
    patchCurrent({}, { go: index + 1 })
  }

  const markReviewAndNext = () => {
    const nextIdx = Math.min(sectionEnd, index + 1)
    patchCurrent({ markedForReview: true }, { go: nextIdx })
  }

  const optionKeys: AnswerKey[] =
    currentQ?.options && Object.keys(currentQ.options).length
      ? ANSWER_KEYS.filter((k) => Boolean(currentQ.options?.[k]))
      : (['A', 'B', 'C', 'D'] as AnswerKey[])

  return (
    <div className={`ob-shell ob-exam${isReview ? ' is-review' : ''}`}>
      <header className="ob-header">
        <strong>{attempt.topicTitle}</strong>
        <span className="ob-brand">ExamPulse</span>
      </header>

      <div className="ob-subhead">
        <div className="ob-sections">
          <span>Sections</span>
          {sim ? (
            sim.sections.map((s, i) => (
              <button
                key={s.name}
                type="button"
                className={`ob-sec-pill${
                  (isReview ? index >= s.start && index < s.start + s.count : i === sim.active)
                    ? ' active'
                    : ''
                }`}
                disabled={!isReview && i !== sim.active}
                onClick={() => isReview && setIndex(s.start)}
              >
                {s.name}
              </button>
            ))
          ) : (
            <button type="button" className="ob-sec-pill active">
              Sectional
            </button>
          )}
        </div>
        <label className="ob-lang">
          Language
          <select defaultValue="en">
            <option value="en">English</option>
          </select>
        </label>
        <div className="ob-timer-wrap">
          {!isReview ? (
            <>
              <span
                className={`ob-timer${remainingMs < 60_000 ? ' urgent' : ''}`}
              >
                Time Left: {formatClock(remainingMs)}
              </span>
              <button
                type="button"
                className="ob-pause"
                onClick={() => setConfirmSubmit(true)}
              >
                {finishLabel}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="ob-pause"
              onClick={() => setMode('result')}
            >
              Scorecard
            </button>
          )}
        </div>
      </div>

      <div className={`ob-exam-body${paletteOpen ? '' : ' palette-collapsed'}`}>
        <main className="ob-q-panel">
          {currentQ ? (
            <>
              <h2>Question No {index + 1}</h2>
              {currentQ.stem ? (
                <div className="ob-stem">
                  <p>{currentQ.stem}</p>
                  {currentQ.options && (
                    <div className="ob-opts" role="radiogroup">
                      {optionKeys.map((key) => {
                        const label = currentQ.options?.[key]
                        if (!label) return null
                        const active = currentState.choice === key
                        return (
                          <button
                            key={key}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            className={active ? 'active' : undefined}
                            disabled={isReview}
                            onClick={() =>
                              patchCurrent({ choice: key as AnswerKey })
                            }
                          >
                            <em>({key.toLowerCase()})</em> {label}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {currentQ.prompt && (
                    <p className="ob-prompt">{currentQ.prompt}</p>
                  )}
                  <div className="ob-image-wrap">
                    <img
                      src={currentQ.imageDataUrl}
                      alt={`Question ${index + 1}`}
                    />
                  </div>
                  {!isReview && (
                    <div className="ob-opts letters" role="radiogroup">
                      {ANSWER_KEYS.slice(0, 5).map((key) => (
                        <button
                          key={key}
                          type="button"
                          role="radio"
                          aria-checked={currentState.choice === key}
                          className={
                            currentState.choice === key ? 'active' : undefined
                          }
                          onClick={() =>
                            patchCurrent({ choice: key as AnswerKey })
                          }
                        >
                          ({key.toLowerCase()})
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}

              {isReview && (
                <div className="ob-review">
                  <p>
                    Correct: <strong>{currentQ.answerKey}</strong>
                    {currentState.choice
                      ? ` · You: ${currentState.choice}`
                      : ' · Not attempted'}
                    {reviewRow && (
                      <span
                        className={`pex-pill ${
                          reviewRow.isSkipped
                            ? 'skip'
                            : reviewRow.isCorrect
                              ? 'ok'
                              : 'bad'
                        }`}
                      >
                        {reviewRow.isSkipped
                          ? 'Skipped'
                          : reviewRow.isCorrect
                            ? 'Correct'
                            : 'Wrong'}
                      </span>
                    )}
                  </p>
                  {currentQ.explanation && <p>{currentQ.explanation}</p>}
                  {currentQ.solutionImageDataUrl && (
                    <div className="ob-image-wrap solution">
                      <img
                        src={currentQ.solutionImageDataUrl}
                        alt="Solution"
                      />
                    </div>
                  )}
                  {reviewRow && !reviewRow.isCorrect && (
                    <div className="pi-reasons" role="group" aria-label="Mistake reason">
                      <span>
                        {reviewRow.isSkipped ? 'Add to review as' : 'Why did you miss it?'}
                      </span>
                      {MISTAKE_REASONS.map(([reason, label]) => (
                        <button
                          key={reason}
                          type="button"
                          aria-pressed={currentState.mistakeReason === reason}
                          className={currentState.mistakeReason === reason ? 'on' : undefined}
                          onClick={() => {
                            const { mistakeReason: prev, ...rest } = currentState
                            saveReviewEdit({
                              ...attempt,
                              answers: {
                                ...attempt.answers,
                                [currentQ.id]:
                                  prev === reason ? rest : { ...rest, mistakeReason: reason },
                              },
                            })
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  <AiExplain
                    key={currentQ.id}
                    question={currentQ}
                    choice={currentState.choice}
                  />
                </div>
              )}

              <div className="ob-q-actions">
                {!isReview && (
                  <>
                    <button
                      type="button"
                      className="ob-btn light"
                      onClick={markReviewAndNext}
                    >
                      Mark for Review &amp; Next
                    </button>
                    <button
                      type="button"
                      className="ob-btn light"
                      onClick={() => patchCurrent({ choice: null })}
                    >
                      Clear Response
                    </button>
                    <button
                      type="button"
                      className="ob-btn solid"
                      onClick={saveAndNext}
                    >
                      Save &amp; Next
                    </button>
                  </>
                )}
                {isReview && (
                  <>
                    <button
                      type="button"
                      className="ob-btn light"
                      disabled={index <= 0}
                      onClick={() => setIndex((i) => Math.max(0, i - 1))}
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="ob-btn solid"
                      disabled={index >= total - 1}
                      onClick={() =>
                        setIndex((i) => Math.min(total - 1, i + 1))
                      }
                    >
                      Next
                    </button>
                  </>
                )}
              </div>
            </>
          ) : (
            <p className="lede">Question missing from bank.</p>
          )}
        </main>

        <aside className="ob-palette" aria-label="Question palette">
          <button
            type="button"
            className="ob-palette-toggle"
            onClick={() => setPaletteOpen((v) => !v)}
            aria-label={paletteOpen ? 'Collapse palette' : 'Expand palette'}
          >
            {paletteOpen ? '»' : '«'}
          </button>
          {paletteOpen && (
            <>
              <div className="ob-pal-stats">
                <span>
                  <i className="ob-leg green" /> {answered} Answered
                </span>
                <span>
                  <i className="ob-leg orange" /> {notAnswered} Not Answered
                </span>
                <span>
                  <i className="ob-leg purple" /> {marked} Marked
                </span>
                <span>
                  <i className="ob-leg grey" /> {notVisited} Not Visited
                </span>
              </div>
              <div className="ob-pal-grid">
                {attempt.questionIds.map((qid, i) => {
                  if (!isReview && activeSection && (i < activeSection.start || i > sectionEnd)) {
                    return null
                  }
                  const st = attempt.answers[qid] ?? emptyAttemptState()
                  const row = score?.perQuestion[i]
                  let cls = 'ob-pal'
                  if (isReview && row) {
                    cls += row.isSkipped
                      ? ' skip'
                      : row.isCorrect
                        ? ' ok'
                        : ' bad'
                  } else if (st.choice && st.markedForReview) {
                    cls += ' ans-mark'
                  } else if (st.markedForReview) {
                    cls += ' mark'
                  } else if (st.choice) {
                    cls += ' ans'
                  } else if (st.visited) {
                    cls += ' visit'
                  } else {
                    cls += ' grey'
                  }
                  if (i === index) cls += ' current'
                  return (
                    <button
                      key={qid}
                      type="button"
                      className={cls}
                      onClick={() => setIndex(i)}
                    >
                      {i + 1}
                    </button>
                  )
                })}
              </div>
              <div className="ob-pal-foot">
                <button
                  type="button"
                  className="ob-btn light"
                  onClick={() => setMode('instructions')}
                >
                  Instructions
                </button>
                {!isReview && (
                  <button
                    type="button"
                    className="ob-btn solid"
                    onClick={() => setConfirmSubmit(true)}
                  >
                    {finishLabel}
                  </button>
                )}
              </div>
            </>
          )}
        </aside>
      </div>

      {confirmSubmit && (
        <div className="pex-modal" role="dialog" aria-modal="true">
          <div className="pex-modal-card">
            <h2>{hasNextSection ? `Finish ${activeSection?.name}?` : 'Submit test?'}</h2>
            <p>
              {hasNextSection
                ? 'The next section starts now and you can’t return to this one. '
                : `Answered ${answered}/${total}. Marked ${marked}. `}
              Time left{' '}
              {formatClock(remainingMs)}.
            </p>
            <div className="pex-result-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() =>
                  hasNextSection && sim
                    ? void advanceSection(openSection(attemptRef.current ?? attempt, sim.active + 1))
                    : void submit()
                }
              >
                {hasNextSection ? 'Next section' : 'Submit now'}
              </button>
              <button
                type="button"
                className="btn ghost-btn"
                onClick={() => setConfirmSubmit(false)}
              >
                Keep solving
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
