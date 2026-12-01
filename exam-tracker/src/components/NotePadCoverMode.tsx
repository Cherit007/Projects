import { useEffect, useMemo, useState } from 'react'
import { progressiveHideMarkdown } from '../utils/noteExtras'
import {
  extractExplainPrompts,
  extractFormulaPrompts,
  extractKeyTermsFromNotes,
  shuffleInPlace,
  typedAnswerOk,
} from '../utils/noteStudyExtras'
import {
  extractClozesFromNote,
  type ClozeItem,
} from '../utils/noteStudy'
import {
  noteBlocks,
  noteTitle,
  type VideoNoteEntry,
} from '../utils/videoNotes'

type Card = ClozeItem & { noteTitle: string }

export type RecallMode =
  | 'tape'
  | 'type'
  | 'match'
  | 'blurt'
  | 'quick'
  | 'formula'
  | 'explain'
  | 'progressive'

type Props = {
  notes: VideoNoteEntry[]
  onClose: () => void
  /** Optional initial mode */
  initialMode?: RecallMode
  /** Persist Remembered / Partial / Forgot (Notes revision). */
  onGrade?: (result: 'remembered' | 'partial' | 'forgot') => void
}

/**
 * Recall Studio — active recall over existing notes (never mutates source).
 */
export function NotePadCoverMode({
  notes,
  onClose,
  initialMode = 'tape',
  onGrade,
}: Props) {
  const [mode, setMode] = useState<RecallMode>(initialMode)
  const deck = useMemo(() => {
    const out: Card[] = []
    const seen = new Set<string>()
    for (const n of notes) {
      const title = noteTitle(n)
      for (const c of extractClozesFromNote(n)) {
        const k = `${c.stem}::${c.answer}`.toLowerCase()
        if (seen.has(k)) continue
        seen.add(k)
        out.push({ ...c, noteTitle: title })
      }
    }
    return out
  }, [notes])

  const terms = useMemo(() => extractKeyTermsFromNotes(notes), [notes])
  const formulas = useMemo(() => extractFormulaPrompts(notes), [notes])
  const explains = useMemo(() => extractExplainPrompts(notes), [notes])

  return (
    <div className="an-cover" role="dialog" aria-label="Recall Studio">
      <header className="an-cover-top">
        <strong>Recall Studio</strong>
        <nav className="an-cover-modes" aria-label="Recall mode">
          {(
            [
              ['tape', 'Tape'],
              ['type', 'Type'],
              ['match', 'Match'],
              ['blurt', 'Blurt'],
              ['quick', 'Quick'],
              ['formula', 'Formula'],
              ['explain', 'Explain'],
              ['progressive', 'Progressive'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={mode === id ? 'on' : ''}
              onClick={() => setMode(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <button type="button" className="an-cover-close" onClick={onClose}>
          Done
        </button>
      </header>

      {mode === 'tape' && <TapeMode deck={deck} onClose={onClose} />}
      {mode === 'type' && <TypeMode deck={deck} onClose={onClose} />}
      {mode === 'match' && <MatchMode deck={deck} onClose={onClose} />}
      {mode === 'blurt' && (
        <BlurtMode notes={notes} terms={terms} onClose={onClose} />
      )}
      {mode === 'quick' && (
        <QuickMode deck={deck} onClose={onClose} onGrade={onGrade} />
      )}
      {mode === 'formula' && (
        <FormulaMode prompts={formulas} onClose={onClose} onGrade={onGrade} />
      )}
      {mode === 'explain' && (
        <ExplainMode prompts={explains} onClose={onClose} onGrade={onGrade} />
      )}
      {mode === 'progressive' && (
        <ProgressiveMode notes={notes} onClose={onClose} />
      )}
    </div>
  )
}

function ProgressiveMode({
  notes,
  onClose,
}: {
  notes: VideoNoteEntry[]
  onClose: () => void
}) {
  const [hideFormulas, setHideFormulas] = useState(true)
  const [hideExamples, setHideExamples] = useState(true)
  const [hideImportant, setHideImportant] = useState(false)
  const [hideParas, setHideParas] = useState(false)
  const [revealAll, setRevealAll] = useState(false)

  const views = useMemo(() => {
    return notes.map((n) => {
      const raw = noteBlocks(n)
        .filter((b) => b.type === 'text')
        .map((b) => (b.type === 'text' ? b.text : ''))
        .join('\n\n')
      const hidden = revealAll
        ? raw
        : progressiveHideMarkdown(raw, {
            formulas: hideFormulas,
            examples: hideExamples,
            important: hideImportant,
            paragraphs: hideParas,
          })
      return { id: n.id, title: noteTitle(n), text: hidden, images: noteBlocks(n).filter((b) => b.type === 'image') }
    })
  }, [notes, hideFormulas, hideExamples, hideImportant, hideParas, revealAll])

  return (
    <div className="an-cover-blurt">
      <div className="an-cover-meta">
        <span>Progressive reveal — hide sections, then uncover</span>
      </div>
      <div className="an-cover-cues" aria-label="Hide options">
        <label className="an-cover-cue">
          <input
            type="checkbox"
            checked={hideFormulas}
            onChange={(e) => setHideFormulas(e.target.checked)}
          />{' '}
          Formulas
        </label>
        <label className="an-cover-cue">
          <input
            type="checkbox"
            checked={hideExamples}
            onChange={(e) => setHideExamples(e.target.checked)}
          />{' '}
          Examples
        </label>
        <label className="an-cover-cue">
          <input
            type="checkbox"
            checked={hideImportant}
            onChange={(e) => setHideImportant(e.target.checked)}
          />{' '}
          Important
        </label>
        <label className="an-cover-cue">
          <input
            type="checkbox"
            checked={hideParas}
            onChange={(e) => setHideParas(e.target.checked)}
          />{' '}
          Long paras
        </label>
      </div>
      <div className="an-cover-blurt-notes">
        {views.map((v) => (
          <article key={v.id}>
            <strong>{v.title}</strong>
            <pre className="an-cover-blurt-mine">
              {v.text
                .replace(/==••••==/g, revealAll ? '' : '••••')
                .replace(/==([^=]+)==/g, revealAll ? '$1' : '••••')}
            </pre>
            {!revealAll &&
              v.images.map((img) =>
                img.type === 'image' ? (
                  <p key={img.id} className="an-cover-from">
                    [Image hidden — reveal all to show]
                  </p>
                ) : null,
              )}
            {revealAll &&
              v.images.map((img) =>
                img.type === 'image' ? (
                  <img
                    key={img.id}
                    src={img.image.dataUrl}
                    alt=""
                    style={{ maxWidth: '100%', borderRadius: 8 }}
                  />
                ) : null,
              )}
          </article>
        ))}
      </div>
      <div className="an-cover-actions">
        <button
          type="button"
          className="an-cover-knew"
          onClick={() => setRevealAll((r) => !r)}
        >
          {revealAll ? 'Hide again' : 'Reveal all'}
        </button>
        <button type="button" className="an-cover-ghost" onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  )
}

function EmptyClozes({ onClose }: { onClose: () => void }) {
  return (
    <div className="an-cover-empty">
      <p>
        No highlights yet. Select an answer in a note and tap Cloze (or ⌘H),
        then come back.
      </p>
      <button type="button" className="an-cover-primary" onClick={onClose}>
        Back to notes
      </button>
    </div>
  )
}

function DonePanel({
  total,
  label,
  onClose,
  onAgain,
}: {
  total: number
  label: string
  onClose: () => void
  onAgain: () => void
}) {
  return (
    <div className="an-cover-done">
      <p>
        Nice — you cleared {total} {label}
        {total === 1 ? '' : 's'}.
      </p>
      <button type="button" className="an-cover-primary" onClick={onClose}>
        Back to notes
      </button>
      <button type="button" className="an-cover-ghost" onClick={onAgain}>
        Run again
      </button>
    </div>
  )
}

/* ——— Tape (existing cover/reveal) ——— */
function TapeMode({
  deck,
  onClose,
}: {
  deck: Card[]
  onClose: () => void
}) {
  const [order, setOrder] = useState<number[]>([])
  const [cursor, setCursor] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [cleared, setCleared] = useState(0)

  useEffect(() => {
    setOrder(deck.map((_, i) => i))
    setCursor(0)
    setRevealed(false)
    setCleared(0)
  }, [deck])

  const total = deck.length
  const remaining = order.length - cursor
  const done = total > 0 && remaining <= 0
  const card = !done && order[cursor] != null ? deck[order[cursor]!] : null
  const progress = total === 0 ? 0 : Math.round((cleared / total) * 100)

  const advance = (knew: boolean) => {
    if (order[cursor] == null) return
    setRevealed(false)
    if (knew) {
      setCleared((c) => c + 1)
      setCursor((c) => c + 1)
      return
    }
    const i = order[cursor]!
    setOrder((prev) => [...prev.slice(0, cursor), ...prev.slice(cursor + 1), i])
  }

  if (!total) return <EmptyClozes onClose={onClose} />
  if (done) {
    return (
      <DonePanel
        total={total}
        label="tape"
        onClose={onClose}
        onAgain={() => {
          setOrder(deck.map((_, i) => i))
          setCursor(0)
          setRevealed(false)
          setCleared(0)
        }}
      />
    )
  }

  return (
    <>
      <div className="an-cover-meta">
        <span>
          {cleared + 1} / {total}
        </span>
      </div>
      <div className="an-cover-progress" aria-hidden>
        <i style={{ width: `${progress}%` }} />
      </div>
      {card && (
        <div className="an-cover-card">
          <p className="an-cover-from">{card.noteTitle}</p>
          <p className="an-cover-stem">{card.stem}</p>
          <button
            type="button"
            className={`an-cover-tape${revealed ? ' open' : ''}`}
            onClick={() => setRevealed(true)}
          >
            {revealed ? card.answer : 'Tap to reveal'}
          </button>
          {revealed && (
            <div className="an-cover-actions">
              <button
                type="button"
                className="an-cover-again"
                onClick={() => advance(false)}
              >
                Again
              </button>
              <button
                type="button"
                className="an-cover-knew"
                onClick={() => advance(true)}
              >
                Knew
              </button>
            </div>
          )}
        </div>
      )}
    </>
  )
}

/* ——— Type the answer (Anki-style) ——— */
function TypeMode({
  deck,
  onClose,
}: {
  deck: Card[]
  onClose: () => void
}) {
  const [order, setOrder] = useState<number[]>([])
  const [cursor, setCursor] = useState(0)
  const [typed, setTyped] = useState('')
  const [feedback, setFeedback] = useState<'ok' | 'miss' | null>(null)
  const [cleared, setCleared] = useState(0)

  useEffect(() => {
    setOrder(shuffleInPlace(deck.map((_, i) => i)))
    setCursor(0)
    setTyped('')
    setFeedback(null)
    setCleared(0)
  }, [deck])

  const total = deck.length
  const done = total > 0 && cursor >= order.length
  const card = !done && order[cursor] != null ? deck[order[cursor]!] : null
  const progress = total === 0 ? 0 : Math.round((cleared / total) * 100)

  const check = () => {
    if (!card || feedback) return
    const ok = typedAnswerOk(typed, card.answer)
    setFeedback(ok ? 'ok' : 'miss')
    if (ok) setCleared((c) => c + 1)
  }

  const next = () => {
    if (!card) return
    if (feedback === 'miss') {
      // Requeue weak card
      const i = order[cursor]!
      setOrder((prev) => [
        ...prev.slice(0, cursor + 1),
        ...prev.slice(cursor + 1),
        i,
      ])
    }
    setCursor((c) => c + 1)
    setTyped('')
    setFeedback(null)
  }

  if (!total) return <EmptyClozes onClose={onClose} />
  if (done) {
    return (
      <DonePanel
        total={cleared}
        label="typed recall"
        onClose={onClose}
        onAgain={() => {
          setOrder(shuffleInPlace(deck.map((_, i) => i)))
          setCursor(0)
          setTyped('')
          setFeedback(null)
          setCleared(0)
        }}
      />
    )
  }

  return (
    <>
      <div className="an-cover-meta">
        <span>
          {Math.min(cleared + 1, total)} / {total} · type the blank
        </span>
      </div>
      <div className="an-cover-progress" aria-hidden>
        <i style={{ width: `${progress}%` }} />
      </div>
      {card && (
        <div className="an-cover-card">
          <p className="an-cover-from">{card.noteTitle}</p>
          <p className="an-cover-stem">{card.stem}</p>
          <form
            className="an-cover-type-form"
            onSubmit={(e) => {
              e.preventDefault()
              if (feedback) next()
              else check()
            }}
          >
            <input
              type="text"
              className={`an-cover-type-input${
                feedback === 'ok' ? ' ok' : feedback === 'miss' ? ' miss' : ''
              }`}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Type the answer…"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              disabled={!!feedback}
              aria-label="Your answer"
            />
            {feedback === 'miss' && (
              <p className="an-cover-type-answer">Answer: {card.answer}</p>
            )}
            {feedback === 'ok' && (
              <p className="an-cover-type-ok">Correct</p>
            )}
            <button type="submit" className="an-cover-knew">
              {feedback ? 'Next' : 'Check'}
            </button>
          </form>
        </div>
      )}
    </>
  )
}

/* ——— Match (Quizlet-style) ——— */
function MatchMode({
  deck,
  onClose,
}: {
  deck: Card[]
  onClose: () => void
}) {
  const pairs = useMemo(() => deck.slice(0, 8), [deck])
  const [leftSel, setLeftSel] = useState<string | null>(null)
  const [matched, setMatched] = useState<Set<string>>(new Set())
  const [wrong, setWrong] = useState<string | null>(null)
  const [seed, setSeed] = useState(0)
  const stems = useMemo(
    () => shuffleInPlace(pairs.map((p) => p.id)),
    [pairs, seed],
  )
  const answers = useMemo(
    () =>
      shuffleInPlace(pairs.map((p) => ({ id: p.id, answer: p.answer }))),
    [pairs, seed],
  )

  useEffect(() => {
    setLeftSel(null)
    setMatched(new Set())
    setWrong(null)
  }, [pairs])

  if (!pairs.length) return <EmptyClozes onClose={onClose} />

  const done = matched.size >= pairs.length
  const byId = new Map(pairs.map((p) => [p.id, p]))

  const pickLeft = (id: string) => {
    if (matched.has(id)) return
    setWrong(null)
    setLeftSel(id)
  }

  const pickRight = (id: string) => {
    if (matched.has(id) || !leftSel) return
    if (leftSel === id) {
      setMatched((prev) => new Set(prev).add(id))
      setLeftSel(null)
      setWrong(null)
      return
    }
    setWrong(id)
    window.setTimeout(() => setWrong(null), 450)
  }

  if (done) {
    return (
      <DonePanel
        total={pairs.length}
        label="match"
        onClose={onClose}
        onAgain={() => {
          setMatched(new Set())
          setLeftSel(null)
          setWrong(null)
          setSeed((s) => s + 1)
        }}
      />
    )
  }

  return (
    <>
      <div className="an-cover-meta">
        <span>
          Match {matched.size} / {pairs.length}
        </span>
      </div>
      <div className="an-cover-progress" aria-hidden>
        <i style={{ width: `${(matched.size / pairs.length) * 100}%` }} />
      </div>
      <div className="an-cover-match">
        <div className="an-cover-match-col" aria-label="Prompts">
          {stems.map((id) => {
            const c = byId.get(id)
            if (!c) return null
            const on = matched.has(id)
            return (
              <button
                key={`L-${id}`}
                type="button"
                disabled={on}
                className={`an-cover-match-chip${
                  leftSel === id ? ' sel' : ''
                }${on ? ' done' : ''}`}
                onClick={() => pickLeft(id)}
              >
                {c.stem.replace(/_____/g, '…')}
              </button>
            )
          })}
        </div>
        <div className="an-cover-match-col" aria-label="Answers">
          {answers.map((a) => {
            const on = matched.has(a.id)
            return (
              <button
                key={`R-${a.id}`}
                type="button"
                disabled={on || !leftSel}
                className={`an-cover-match-chip answer${
                  wrong === a.id ? ' miss' : ''
                }${on ? ' done' : ''}`}
                onClick={() => pickRight(a.id)}
              >
                {a.answer}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}

/* ——— Quick Recall: reveal + Remembered / Partial / Forgot ——— */
function QuickMode({
  deck,
  onClose,
  onGrade,
}: {
  deck: Card[]
  onClose: () => void
  onGrade?: (result: 'remembered' | 'partial' | 'forgot') => void
}) {
  const [order, setOrder] = useState<number[]>([])
  const [cursor, setCursor] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [cleared, setCleared] = useState(0)

  useEffect(() => {
    setOrder(deck.map((_, i) => i))
    setCursor(0)
    setRevealed(false)
    setCleared(0)
  }, [deck])

  const total = deck.length
  const done = total > 0 && cursor >= order.length
  const card = !done && order[cursor] != null ? deck[order[cursor]!] : null

  const grade = (result: 'remembered' | 'partial' | 'forgot') => {
    onGrade?.(result)
    if (result === 'remembered') setCleared((c) => c + 1)
    setRevealed(false)
    setCursor((c) => c + 1)
  }

  if (!total) return <EmptyClozes onClose={onClose} />
  if (done) {
    return (
      <DonePanel
        total={cleared}
        label="quick recall"
        onClose={onClose}
        onAgain={() => {
          setOrder(deck.map((_, i) => i))
          setCursor(0)
          setRevealed(false)
          setCleared(0)
        }}
      />
    )
  }

  return (
    <>
      <div className="an-cover-meta">
        <span>
          Quick {cursor + 1} / {total}
        </span>
      </div>
      {card && (
        <div className="an-cover-card">
          <p className="an-cover-from">{card.noteTitle}</p>
          <p className="an-cover-stem">{card.stem}</p>
          {!revealed ? (
            <button
              type="button"
              className="an-cover-tape"
              onClick={() => setRevealed(true)}
            >
              Reveal answer
            </button>
          ) : (
            <>
              <p className="an-cover-answer">{card.answer}</p>
              <div className="an-cover-actions">
                <button
                  type="button"
                  className="an-cover-again"
                  onClick={() => grade('forgot')}
                >
                  Forgot
                </button>
                <button
                  type="button"
                  className="an-cover-ghost"
                  onClick={() => grade('partial')}
                >
                  Partial
                </button>
                <button
                  type="button"
                  className="an-cover-knew"
                  onClick={() => grade('remembered')}
                >
                  Remembered
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}

function FormulaMode({
  prompts,
  onClose,
  onGrade,
}: {
  prompts: ReturnType<typeof extractFormulaPrompts>
  onClose: () => void
  onGrade?: (result: 'remembered' | 'partial' | 'forgot') => void
}) {
  const [i, setI] = useState(0)
  const [typed, setTyped] = useState('')
  const [show, setShow] = useState(false)
  const p = prompts[i]

  if (!prompts.length) {
    return (
      <div className="an-cover-empty">
        <p>
          No formulas found. Add a Formula template note or a{' '}
          <code>/formula</code> callout.
        </p>
        <button type="button" className="an-cover-primary" onClick={onClose}>
          Back
        </button>
      </div>
    )
  }
  if (!p) {
    return (
      <DonePanel
        total={prompts.length}
        label="formula"
        onClose={onClose}
        onAgain={() => {
          setI(0)
          setTyped('')
          setShow(false)
        }}
      />
    )
  }

  return (
    <div className="an-cover-card">
      <p className="an-cover-from">{p.noteTitle}</p>
      <p className="an-cover-stem">{p.prompt}</p>
      <textarea
        className="an-cover-blurt-area"
        rows={3}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        placeholder="Write the formula from memory…"
      />
      {show && <p className="an-cover-answer">{p.formula}</p>}
      <div className="an-cover-actions">
        {!show ? (
          <button
            type="button"
            className="an-cover-knew"
            onClick={() => setShow(true)}
          >
            Reveal formula
          </button>
        ) : (
          <>
            <button
              type="button"
              className="an-cover-again"
              onClick={() => {
                onGrade?.(
                  typedAnswerOk(typed, p.formula) ? 'remembered' : 'forgot',
                )
                setI((x) => x + 1)
                setTyped('')
                setShow(false)
              }}
            >
              Next
            </button>
          </>
        )}
      </div>
    </div>
  )
}

function ExplainMode({
  prompts,
  onClose,
  onGrade,
}: {
  prompts: ReturnType<typeof extractExplainPrompts>
  onClose: () => void
  onGrade?: (result: 'remembered' | 'partial' | 'forgot') => void
}) {
  const [i, setI] = useState(0)
  const [typed, setTyped] = useState('')
  const [peek, setPeek] = useState(false)
  const p = prompts[i]

  if (!prompts.length) {
    return (
      <div className="an-cover-empty">
        <p>Add headings with short explanations to use Explain It.</p>
        <button type="button" className="an-cover-primary" onClick={onClose}>
          Back
        </button>
      </div>
    )
  }
  if (!p) {
    return (
      <DonePanel
        total={prompts.length}
        label="explain"
        onClose={onClose}
        onAgain={() => {
          setI(0)
          setTyped('')
          setPeek(false)
        }}
      />
    )
  }

  return (
    <div className="an-cover-card">
      <p className="an-cover-from">{p.noteTitle}</p>
      <p className="an-cover-stem">Explain: {p.concept}</p>
      <textarea
        className="an-cover-blurt-area"
        rows={5}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        placeholder="Explain in your own words…"
      />
      {peek && (
        <div className="an-cover-blurt-notes">
          <p>{p.explanation}</p>
        </div>
      )}
      <div className="an-cover-actions">
        {!peek ? (
          <button
            type="button"
            className="an-cover-knew"
            onClick={() => setPeek(true)}
          >
            Compare
          </button>
        ) : (
          <>
            <button
              type="button"
              className="an-cover-again"
              onClick={() => {
                onGrade?.('forgot')
                setI((x) => x + 1)
                setTyped('')
                setPeek(false)
              }}
            >
              Forgot
            </button>
            <button
              type="button"
              className="an-cover-ghost"
              onClick={() => {
                onGrade?.('partial')
                setI((x) => x + 1)
                setTyped('')
                setPeek(false)
              }}
            >
              Partial
            </button>
            <button
              type="button"
              className="an-cover-knew"
              onClick={() => {
                onGrade?.('remembered')
                setI((x) => x + 1)
                setTyped('')
                setPeek(false)
              }}
            >
              Remembered
            </button>
          </>
        )}
      </div>
    </div>
  )
}

/* ——— Blurt (blank-sheet free recall) ——— */
function BlurtMode({
  notes,
  terms,
  onClose,
}: {
  notes: VideoNoteEntry[]
  terms: ReturnType<typeof extractKeyTermsFromNotes>
  onClose: () => void
}) {
  const [draft, setDraft] = useState('')
  const [phase, setPhase] = useState<'write' | 'peek'>('write')
  const cues = terms.slice(0, 12)

  return (
    <div className="an-cover-blurt">
      <div className="an-cover-meta">
        <span>
          {phase === 'write'
            ? 'Write everything you remember — then peek'
            : 'Compare with your notes'}
        </span>
      </div>
      {phase === 'write' ? (
        <>
          {cues.length > 0 && (
            <div className="an-cover-cues" aria-label="Cue words">
              {cues.map((t) => (
                <span key={t.term} className={`an-cover-cue ${t.kind}`}>
                  {t.term}
                </span>
              ))}
            </div>
          )}
          <textarea
            className="an-cover-blurt-area"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Dump the lecture from memory… definitions, formulas, lists…"
            rows={10}
            autoFocus
          />
          <div className="an-cover-actions">
            <button
              type="button"
              className="an-cover-knew"
              onClick={() => setPhase('peek')}
            >
              Peek notes
            </button>
            <button type="button" className="an-cover-ghost" onClick={onClose}>
              Done
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="an-cover-blurt-split">
            <div>
              <p className="an-cover-from">Your blurt</p>
              <pre className="an-cover-blurt-mine">
                {draft.trim() || '(empty)'}
              </pre>
            </div>
            <div>
              <p className="an-cover-from">Notes peek</p>
              <div className="an-cover-blurt-notes">
                {notes.map((n) => (
                  <article key={n.id}>
                    <strong>{noteTitle(n)}</strong>
                    {noteBlocks(n)
                      .filter(
                        (b) => b.type === 'text' && b.text.trim(),
                      )
                      .slice(0, 4)
                      .map((b) =>
                        b.type === 'text' ? (
                          <p key={b.id}>
                            {b.text
                              .replace(/==([^=]+)==/g, '$1')
                              .replace(/\*\*/g, '')}
                          </p>
                        ) : null,
                      )}
                  </article>
                ))}
              </div>
            </div>
          </div>
          <div className="an-cover-actions">
            <button
              type="button"
              className="an-cover-again"
              onClick={() => {
                setDraft('')
                setPhase('write')
              }}
            >
              Blurt again
            </button>
            <button type="button" className="an-cover-knew" onClick={onClose}>
              Done
            </button>
          </div>
        </>
      )}
    </div>
  )
}
