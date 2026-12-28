import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  GAGAN_CATALOG_TOPIC_IDS,
  GAGAN_TOPIC_META,
} from '../data/gaganCatalogMeta'
import {
  GAGAN_COMPLETE_QUANT,
  GAGAN_SECTIONAL_QUANT,
} from '../data/gaganPackShared'
import {
  PERCENTAGE_ANSWER_KEY,
  PERCENTAGE_PACK_TOPIC_ID,
} from '../data/percentageChampionPack'
import { PracticeInsightsPanel } from '../components/PracticeInsightsPanel'
import { SimulationPanel } from '../components/SimulationPanel'
import { TOPICS } from '../data/topics'
import type { Topic, TopicArea } from '../data/types'
import { useQuestionBank } from '../hooks/useQuestionBank'
import {
  ANSWER_KEYS,
  compressQuestionImage,
  formatClock,
  newId,
  scoreAttempt,
  type AnswerKey,
  type BankQuestion,
} from '../utils/questionBank'
import type { SimulationTemplate } from '../utils/examSimulation'
import {
  examFilterOptions,
  matchesExamFilter,
  UNKNOWN_TAG,
  type ExamFilter,
} from '../utils/questionExamTag'
import {
  buildQuestionStatusIndex,
  countByMode,
  filterQuestionsByMode,
  type QuestionPoolMode,
} from '../utils/practicePoolStats'

const AREA_LABEL: Record<TopicArea, string> = {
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

const AREA_CHIPS: Array<TopicArea | 'all'> = [
  'all',
  'quant',
  'english',
  'reasoning',
]

type DraftItem = {
  localId: string
  imageDataUrl: string
  answerKey: AnswerKey
  prompt: string
  explanation: string
  solutionImageDataUrl?: string
}

type DrillPreset = 'topic' | 'sectional' | 'complete' | 'custom'

const PRESETS: Record<
  Exclude<DrillPreset, 'custom'>,
  { q: number; mins: number; marksCorrect: number; marksWrong: number }
> = {
  // Match Practice bank launcher mock (SSC-friendly counts + classic +1/−0.25).
  topic: {
    q: 25,
    mins: 20,
    marksCorrect: 1,
    marksWrong: 0.25,
  },
  sectional: {
    q: 35,
    mins: 25,
    marksCorrect: GAGAN_SECTIONAL_QUANT.marksCorrect,
    marksWrong: GAGAN_SECTIONAL_QUANT.marksWrong,
  },
  complete: {
    q: GAGAN_COMPLETE_QUANT.questionCount,
    mins: GAGAN_COMPLETE_QUANT.durationSec / 60,
    marksCorrect: GAGAN_COMPLETE_QUANT.marksCorrect,
    marksWrong: GAGAN_COMPLETE_QUANT.marksWrong,
  },
}

export function PracticePage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const {
    ready,
    error,
    questions,
    scoringQuestions,
    attempts,
    countsByTopic,
    addQuestions,
    removeQuestion,
    startAttempt,
    startSimulation,
    removeAttempt,
    syncCatalogBank,
  } = useQuestionBank()

  const [topicId, setTopicId] = useState(TOPICS[0]?.id ?? '')
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    TOPICS[0]?.id ? [TOPICS[0].id] : [],
  )
  const [areaFilter, setAreaFilter] = useState<TopicArea | 'all'>('all')
  const [poolMode, setPoolMode] = useState<QuestionPoolMode>('all')
  const [view, setView] = useState<'bank' | 'analysis' | 'simulate'>('bank')
  const [examFilter, setExamFilter] = useState<ExamFilter>({ exam: 'all', year: 'all' })
  const [ingestExam, setIngestExam] = useState('')
  const [ingestYear, setIngestYear] = useState('')
  const [preset, setPreset] = useState<DrillPreset>('topic')
  const [qCount, setQCount] = useState(PRESETS.topic.q)
  const [mins, setMins] = useState(PRESETS.topic.mins)
  const [marksCorrect, setMarksCorrect] = useState(PRESETS.topic.marksCorrect)
  const [marksWrong, setMarksWrong] = useState(PRESETS.topic.marksWrong)
  const [shuffle, setShuffle] = useState(true)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [uploading, setUploading] = useState(false)
  const [drafts, setDrafts] = useState<DraftItem[]>([])
  const [ocrBusy, setOcrBusy] = useState(false)
  const [ocrLabel, setOcrLabel] = useState('')
  const [scanPreview, setScanPreview] = useState('')
  const [toolsOpen, setToolsOpen] = useState(false)
  const scanQRef = useRef<HTMLInputElement>(null)
  const scanSRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const fromQuery = searchParams.get('topic')
    if (!fromQuery) return
    if (TOPICS.some((t) => t.id === fromQuery)) {
      setTopicId(fromQuery)
      setSelectedIds([fromQuery])
    }
  }, [searchParams])

  const statusIndex = useMemo(
    () => buildQuestionStatusIndex(attempts, questions),
    [attempts, questions],
  )

  const examOptions = useMemo(
    () => examFilterOptions(questions, examFilter.exam),
    [questions, examFilter.exam],
  )
  const examFiltered = useMemo(
    () => questions.filter((q) => matchesExamFilter(q, examFilter)),
    [questions, examFilter],
  )
  const filteredCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const q of examFiltered) m.set(q.topicId, (m.get(q.topicId) ?? 0) + 1)
    return m
  }, [examFiltered])
  const dueQuestions = useMemo(
    () => questions.filter((q) => statusIndex.due.has(q.id)),
    [questions, statusIndex],
  )
  const ingestTag = {
    examTag: ingestExam.trim() || undefined,
    examYear: /^(19|20)\d\d$/.test(ingestYear) ? Number(ingestYear) : undefined,
  }

  const gaganMixTopicIds = useMemo(() => [...GAGAN_CATALOG_TOPIC_IDS], [])

  const bankTopics = useMemo(() => {
    const withQs = new Set(
      [...countsByTopic.entries()].filter(([, n]) => n > 0).map(([id]) => id),
    )
    const prefer = new Set([...gaganMixTopicIds, ...withQs])
    const list = TOPICS.filter((t) => prefer.has(t.id))
    // If bank empty, still show Gagan topics so seed CTAs make sense
    if (!list.length) {
      return TOPICS.filter((t) => GAGAN_TOPIC_META.has(t.id))
    }
    return list
  }, [countsByTopic, gaganMixTopicIds])

  const topicsVisible = useMemo(
    () =>
      bankTopics.filter((t) => areaFilter === 'all' || t.area === areaFilter),
    [bankTopics, areaFilter],
  )

  const selectedTopics = useMemo(
    () => TOPICS.filter((t) => selectedIds.includes(t.id)),
    [selectedIds],
  )

  const selectedPool = useMemo(
    () => examFiltered.filter((q) => selectedIds.includes(q.topicId)),
    [examFiltered, selectedIds],
  )

  const filteredPool = useMemo(
    () => filterQuestionsByMode(selectedPool, poolMode, statusIndex),
    [selectedPool, poolMode, statusIndex],
  )

  const modeCounts = useMemo(
    () => countByMode(selectedPool, statusIndex),
    [selectedPool, statusIndex],
  )

  const totalInBank = questions.length
  const gaganLoadedCount = gaganMixTopicIds.filter(
    (id) => (countsByTopic.get(id) ?? 0) > 0,
  ).length
  const available = filteredPool.length
  const focusTopic =
    selectedTopics.find((t) => t.id === topicId) ?? selectedTopics[0]
  const ingestTopicId = topicId || selectedIds[0] || ''

  const recentAttempts = useMemo(() => {
    const set = new Set(selectedIds)
    return attempts
      .filter((a) => {
        if (set.has(a.topicId) || a.simulation) return true
        if (a.topicId.startsWith('multi:')) {
          return a.topicId
            .slice(6)
            .split('+')
            .some((id) => set.has(id))
        }
        return selectedIds.length === 0
      })
      .slice(0, 8)
  }, [attempts, selectedIds])

  const applyPreset = (kind: Exclude<DrillPreset, 'custom'>) => {
    const p = PRESETS[kind]
    setPreset(kind)
    setQCount(p.q)
    setMins(p.mins)
    setMarksCorrect(p.marksCorrect)
    setMarksWrong(p.marksWrong)
  }

  const toggleTopic = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        const next = prev.filter((x) => x !== id)
        if (topicId === id) setTopicId(next[0] ?? '')
        return next
      }
      setTopicId(id)
      return [...prev, id]
    })
  }

  const selectAllVisible = () => {
    const ids = topicsVisible.map((t) => t.id)
    setSelectedIds(ids)
    if (ids[0]) setTopicId(ids[0])
  }

  const openExamWindow = (attemptId: string) => {
    const url = new URL(window.location.href)
    url.hash = `#/practice/exam/${attemptId}`
    const win = window.open(
      url.toString(),
      `exampulse_drill_${attemptId}`,
      'noopener,noreferrer,width=1280,height=860',
    )
    if (!win) navigate(`/practice/exam/${attemptId}`)
  }

  const topicCardMeta = (t: Topic) => {
    const g = GAGAN_TOPIC_META.get(t.id)
    const parts = [AREA_LABEL[t.area]]
    if (g) parts.push(`Batch ${g.batch}`, 'Keys + Solutions')
    else if ((countsByTopic.get(t.id) ?? 0) > 0) parts.push('In bank')
    return parts.join(' · ')
  }

  const unusedPct = (topicIdLocal: string) => {
    const qs = questions.filter((q) => q.topicId === topicIdLocal)
    if (!qs.length) return 100
    const unused = qs.filter((q) => !statusIndex.seen.has(q.id)).length
    return Math.round((unused / qs.length) * 100)
  }

  /* ── seed / OCR helpers (same behavior as before) ── */

  const onPickBulk = async (files: FileList | null) => {
    if (!files?.length) return
    setUploading(true)
    setMsg('')
    try {
      const next: DraftItem[] = []
      for (const file of Array.from(files)) {
        if (!file.type.startsWith('image/')) continue
        const imageDataUrl = await compressQuestionImage(file)
        next.push({
          localId: newId('draft'),
          imageDataUrl,
          answerKey: 'A',
          prompt: '',
          explanation: '',
        })
      }
      if (!next.length) {
        setMsg('No image files found in that selection.')
        return
      }
      setDrafts((prev) => [...prev, ...next])
      setToolsOpen(true)
      setMsg(
        `${next.length} photo${next.length === 1 ? '' : 's'} ready — set each answer, then save all.`,
      )
    } catch {
      setMsg('Could not read one or more photos — try again.')
    } finally {
      setUploading(false)
    }
  }

  const updateDraft = (localId: string, patch: Partial<DraftItem>) => {
    setDrafts((prev) =>
      prev.map((d) => (d.localId === localId ? { ...d, ...patch } : d)),
    )
  }

  const onPickSolution = async (localId: string, file: File | null) => {
    if (!file) return
    try {
      const solutionImageDataUrl = await compressQuestionImage(file)
      updateDraft(localId, { solutionImageDataUrl })
    } catch {
      setMsg('Could not read that solution photo.')
    }
  }

  const onSaveAll = async () => {
    if (!drafts.length) {
      setMsg('Insert question photos first.')
      return
    }
    if (!ingestTopicId) {
      setMsg('Select a topic for this batch.')
      return
    }
    setBusy(true)
    setMsg('')
    try {
      const created = await addQuestions(
        drafts.map((d) => ({
          topicId: ingestTopicId,
          imageDataUrl: d.imageDataUrl,
          answerKey: d.answerKey,
          prompt: d.prompt,
          explanation: d.explanation,
          solutionImageDataUrl: d.solutionImageDataUrl,
          ...ingestTag,
        })),
      )
      setDrafts([])
      setSelectedIds((prev) =>
        prev.includes(ingestTopicId) ? prev : [...prev, ingestTopicId],
      )
      setMsg(
        `Saved ${created.length} question${created.length === 1 ? '' : 's'} to ${
          TOPICS.find((t) => t.id === ingestTopicId)?.title ?? 'topic'
        }.`,
      )
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }

  const onScanScreenshots = async (
    qFiles: FileList | null,
    sFiles: FileList | null,
  ) => {
    if (!qFiles?.length) {
      setMsg('Pick question screenshot(s) first.')
      return
    }
    if (!ingestTopicId) {
      setMsg('Select a topic for OCR import.')
      return
    }
    setOcrBusy(true)
    setOcrLabel('Starting OCR…')
    setMsg('')
    setScanPreview('')
    setToolsOpen(true)
    try {
      const { importMcqsFromScreenshots } = await import(
        '../utils/screenshotImport'
      )
      const { items, preview } = await importMcqsFromScreenshots({
        questionFiles: Array.from(qFiles),
        solutionFiles: sFiles ? Array.from(sFiles) : [],
        answerKeyByNumber:
          ingestTopicId === PERCENTAGE_PACK_TOPIC_ID
            ? PERCENTAGE_ANSWER_KEY
            : undefined,
        onProgress: setOcrLabel,
      })
      setScanPreview(preview)
      if (!items.length) {
        setMsg(
          'No English MCQs found. Try clearer crops of the English column only.',
        )
        return
      }
      const created = await addQuestions(
        items.map((it) => ({
          topicId: ingestTopicId,
          imageDataUrl: it.imageDataUrl,
          answerKey: it.answerKey,
          stem: it.stem,
          options: it.options,
          explanation: it.explanation,
          solutionImageDataUrl: it.solutionImageDataUrl,
          source: 'ocr-screenshot' as const,
          prompt: `Q${it.number}`,
          ...ingestTag,
        })),
      )
      setSelectedIds((prev) =>
        prev.includes(ingestTopicId) ? prev : [...prev, ingestTopicId],
      )
      setMsg(
        `Scanned & saved ${created.length} English question${
          created.length === 1 ? '' : 's'
        }.`,
      )
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Screenshot scan failed')
    } finally {
      setOcrBusy(false)
      setOcrLabel('')
    }
  }

  const startPool = async (pool: BankQuestion[], title: string) => {
    if (!pool.length) return
    setBusy(true)
    setMsg('')
    try {
      const topicIds = [...new Set(pool.map((q) => q.topicId))]
      const count = Math.min(pool.length, Math.max(1, qCount))
      const attempt = await startAttempt(topicIds[0]!, {
        questionCount: count,
        durationSec: Math.max(60, Math.round((mins * 60 * count) / Math.max(1, qCount))),
        marksCorrect,
        marksWrong,
        shuffle,
      }, { topicIds, title, poolQuestionIds: pool.map((q) => q.id) })
      openExamWindow(attempt.id)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not start')
    } finally {
      setBusy(false)
    }
  }

  const onSimulate = async (t: SimulationTemplate) => {
    setBusy(true)
    setMsg('')
    try {
      const attempt = await startSimulation(t)
      openExamWindow(attempt.id)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not start simulation')
    } finally {
      setBusy(false)
    }
  }

  const onStart = async () => {
    if (!selectedIds.length) {
      setMsg('Select at least one topic.')
      return
    }
    if (available <= 0) {
      setMsg(
        poolMode === 'all'
          ? 'No questions in the selected topics yet — sign in and Pull bank, or scan OCR.'
          : `No ${poolMode} questions in this pool — try All or another filter.`,
      )
      return
    }
    setBusy(true)
    setMsg('')
    try {
      const title =
        selectedTopics.length === 1
          ? selectedTopics[0]!.title
          : `Mixed · ${selectedTopics.length} topics`
      const attempt = await startAttempt(selectedIds[0]!, {
        questionCount: qCount,
        durationSec: Math.max(1, mins) * 60,
        marksCorrect,
        marksWrong,
        shuffle,
      }, {
        topicIds: selectedIds,
        title,
        poolQuestionIds: filteredPool.map((q) => q.id),
      })
      openExamWindow(attempt.id)
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Could not start')
    } finally {
      setBusy(false)
    }
  }

  if (!ready) {
    return (
      <div className="pb-page">
        <p className="pb-lede">Loading question bank…</p>
      </div>
    )
  }

  return (
    <div className="pb-page">
      <header className="pb-header">
        <div className="pb-header-copy">
          <div className="pb-title-row">
            <h1>Practice bank</h1>
            <span className="pb-pill">{totalInBank} Qs in bank</span>
            {gaganLoadedCount > 0 ? (
              <span className="pb-pill muted">
                Gagan {gaganLoadedCount}/{gaganMixTopicIds.length} topics
              </span>
            ) : null}
          </div>
          <p className="pb-lede">
            Questions load from the Firebase catalog into your local bank when
            you are signed in. Select topics, filter unused/missed, and start a
            timed drill.
          </p>
        </div>
        <div className="pb-header-actions">
          <button
            type="button"
            className="pb-btn ghost"
            disabled={busy || ocrBusy}
            onClick={() => {
              setToolsOpen(true)
              scanQRef.current?.click()
            }}
          >
            <span className="material-symbols-outlined" aria-hidden>
              document_scanner
            </span>
            Scan OCR
          </button>
          <button
            type="button"
            className="pb-btn soft"
            disabled={busy || ocrBusy}
            onClick={() => {
              setBusy(true)
              setMsg('')
              void syncCatalogBank()
                .then((r) => {
                  if (!r.signedIn) {
                    setMsg(
                      'Sign in to pull the shared Gagan bank from Firebase.',
                    )
                    return
                  }
                  if (!r.totalCatalog) {
                    setMsg(
                      'Catalog is empty. Run npm run seed:qbank (with a service account) then publish firestore.rules.',
                    )
                    return
                  }
                  setMsg(
                    r.added || r.updated
                      ? `Pulled catalog: +${r.added} new, ${r.updated} updated (${r.totalCatalog} in Firebase).`
                      : `Bank already matches catalog (${r.totalCatalog} questions).`,
                  )
                })
                .catch((e) =>
                  setMsg(
                    e instanceof Error
                      ? e.message
                      : 'Could not pull catalog from Firebase',
                  ),
                )
                .finally(() => setBusy(false))
            }}
          >
            <span className="material-symbols-outlined" aria-hidden>
              cloud_sync
            </span>
            Pull bank
          </button>
        </div>
      </header>

      {(error || msg) && (
        <div
          className={`pb-banner${error && !msg ? ' error' : ''}`}
          role="status"
        >
          {msg || error}
        </div>
      )}

      <div className="pb-mode-row pi-views" role="tablist" aria-label="Practice views">
        {(
          [
            ['bank', 'Question bank'],
            ['simulate', 'Exam simulation'],
            ['analysis', 'Analysis'],
          ] as const
        ).map(([v, label]) => (
          <button
            key={v}
            type="button"
            role="tab"
            aria-selected={view === v}
            className={`pb-chip${view === v ? ' active' : ''}`}
            onClick={() => setView(v)}
          >
            {label}
          </button>
        ))}
        {statusIndex.reviewPending > 0 && (
          <button
            type="button"
            className="pb-btn soft pi-due"
            disabled={busy || !dueQuestions.length}
            onClick={() => void startPool(dueQuestions, 'Mistake review')}
          >
            {dueQuestions.length
              ? `Review ${dueQuestions.length} due mistake${dueQuestions.length === 1 ? '' : 's'}`
              : `${statusIndex.reviewPending} mistake${statusIndex.reviewPending === 1 ? '' : 's'} scheduled for review`}
          </button>
        )}
      </div>

      {view === 'simulate' && (
        <SimulationPanel
          questions={questions}
          busy={busy}
          onStart={(t) => void onSimulate(t)}
        />
      )}
      {view === 'analysis' && (
        <PracticeInsightsPanel
          attempts={attempts}
          questions={scoringQuestions}
          busy={busy}
          onDrill={(ids) =>
            void startPool(
              questions.filter((q) => ids.includes(q.topicId)),
              'Slow topics drill',
            )
          }
        />
      )}

      {view === 'bank' && (
      <div className="pb-layout">
        <section className="pb-panel pb-topics" aria-label="Topic filters">
          <div className="pb-mode-row" role="tablist" aria-label="Question mode">
            {(
              [
                ['all', 'All'],
                ['unused', 'Unused'],
                ['incorrect', 'Incorrect'],
                ['marked', 'Marked'],
                ['due', 'Due for review'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={poolMode === mode}
                className={`pb-chip${poolMode === mode ? ' active' : ''}`}
                onClick={() => setPoolMode(mode)}
              >
                {label} ({modeCounts[mode]})
              </button>
            ))}
          </div>

          <div className="pi-filters">
            <label>
              Exam
              <select
                value={examFilter.exam}
                onChange={(e) => setExamFilter({ exam: e.target.value, year: 'all' })}
              >
                <option value="all">All exams</option>
                {examOptions.exams.map(([e, n]) => (
                  <option key={e} value={e}>
                    {e === UNKNOWN_TAG ? 'Unknown' : e} ({n})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Year
              <select
                value={examFilter.year}
                onChange={(e) => setExamFilter((f) => ({ ...f, year: e.target.value }))}
              >
                <option value="all">All years</option>
                {examOptions.years.map(([y, n]) => (
                  <option key={y} value={y}>
                    {y === UNKNOWN_TAG ? 'Unknown' : y} ({n})
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="pb-area-row">
            <div className="pb-area-chips">
              {AREA_CHIPS.map((area) => (
                <button
                  key={area}
                  type="button"
                  className={`pb-chip soft${areaFilter === area ? ' active' : ''}`}
                  onClick={() => setAreaFilter(area)}
                >
                  {area === 'all' ? 'All areas' : AREA_LABEL[area]}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="pb-link"
              onClick={selectAllVisible}
            >
              Select all ({topicsVisible.length})
            </button>
          </div>

          <div className="pb-topic-grid">
            {topicsVisible.map((t) => {
              const count = filteredCounts.get(t.id) ?? 0
              const selected = selectedIds.includes(t.id)
              const unused = unusedPct(t.id)
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`pb-topic-card${selected ? ' selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => toggleTopic(t.id)}
                >
                  <span className="pb-topic-check" aria-hidden>
                    {selected ? (
                      <span className="material-symbols-outlined filled">
                        check_box
                      </span>
                    ) : (
                      <span className="material-symbols-outlined">
                        check_box_outline_blank
                      </span>
                    )}
                  </span>
                  <span className="pb-topic-body">
                    <span className="pb-topic-top">
                      <strong>{t.title}</strong>
                      <em>{count} Qs</em>
                    </span>
                    <span className="pb-topic-meta">{topicCardMeta(t)}</span>
                    <span className="pb-topic-unused">{unused}% unused</span>
                  </span>
                </button>
              )
            })}

            <button
              type="button"
              className="pb-topic-card dashed"
              onClick={() => {
                setToolsOpen(true)
                scanQRef.current?.click()
              }}
            >
              <span className="material-symbols-outlined" aria-hidden>
                document_scanner
              </span>
              <span>Scan new screenshots (OCR)</span>
            </button>
          </div>
        </section>

        <aside className="pb-side">
          <section className="pb-panel pb-launcher" aria-label="Timed drill">
            <div className="pb-launcher-head">
              <div>
                <p className="pb-kicker">Timed drill launcher</p>
                <h2>
                  {focusTopic?.title ??
                    (selectedIds.length
                      ? `${selectedIds.length} topics`
                      : 'Pick topics')}
                </h2>
              </div>
              <span className="pb-pill soft">{available} Qs available</span>
            </div>

            <div className="pb-preset-row">
              <button
                type="button"
                className={`pb-chip soft${preset === 'topic' ? ' active' : ''}`}
                onClick={() => applyPreset('topic')}
              >
                Topic test · {PRESETS.topic.q}Q
              </button>
              <button
                type="button"
                className={`pb-chip soft${preset === 'sectional' ? ' active' : ''}`}
                onClick={() => applyPreset('sectional')}
              >
                Sectional · {PRESETS.sectional.q}Q
              </button>
              <button
                type="button"
                className={`pb-chip soft${preset === 'complete' ? ' active' : ''}`}
                onClick={() => applyPreset('complete')}
              >
                Complete · {PRESETS.complete.q}Q
              </button>
            </div>

            <div className="pb-config-grid">
              <label>
                Questions
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, available || 100)}
                  value={qCount}
                  onChange={(e) => {
                    setPreset('custom')
                    setQCount(Number(e.target.value) || 1)
                  }}
                />
              </label>
              <label>
                Minutes
                <input
                  type="number"
                  min={1}
                  value={mins}
                  onChange={(e) => {
                    setPreset('custom')
                    setMins(Number(e.target.value) || 1)
                  }}
                />
              </label>
              <label>
                + marks
                <input
                  type="number"
                  step={0.25}
                  value={marksCorrect}
                  onChange={(e) => {
                    setPreset('custom')
                    setMarksCorrect(Number(e.target.value) || 0)
                  }}
                />
              </label>
              <label>
                − marks
                <input
                  type="number"
                  step={0.25}
                  value={marksWrong}
                  onChange={(e) => {
                    setPreset('custom')
                    setMarksWrong(Number(e.target.value) || 0)
                  }}
                />
              </label>
            </div>

            <div className="pb-launcher-foot">
              <label className="pb-check">
                <input
                  type="checkbox"
                  checked={shuffle}
                  onChange={(e) => setShuffle(e.target.checked)}
                />
                Shuffle questions
              </label>
              <span className="pb-summary">
                {Math.min(qCount, available)} of {available} ·{' '}
                {formatClock(mins * 60, 'sec')}
              </span>
            </div>

            <button
              type="button"
              className="pb-btn primary wide"
              disabled={busy || available === 0 || !selectedIds.length}
              onClick={() => void onStart()}
            >
              <span className="material-symbols-outlined" aria-hidden>
                timer
              </span>
              Start timed drill
            </button>
          </section>

          <section className="pb-panel pb-recent" aria-label="Recent drills">
            <div className="pb-recent-head">
              <h3>Recent drills</h3>
              <span className="pb-pill muted tiny">Firebase synced</span>
            </div>
            {recentAttempts.length === 0 ? (
              <div className="pb-empty">
                <span className="material-symbols-outlined" aria-hidden>
                  history
                </span>
                <p>
                  No attempts for this pool yet. Launch a timed drill to track
                  accuracy, speed, and weak subtopics.
                </p>
              </div>
            ) : (
              <ul className="pb-attempt-list">
                {recentAttempts.map((a) => {
                  const qs = scoringQuestions.filter((q) =>
                    a.questionIds.includes(q.id),
                  )
                  const score =
                    a.status === 'submitted' ? scoreAttempt(a, qs) : null
                  return (
                    <li key={a.id}>
                      <div>
                        <strong>{a.topicTitle}</strong>
                        <span>
                          {a.status === 'submitted' && score
                            ? `${score.marks}/${score.maxMarks} · ${score.accuracy}%`
                            : 'In progress'}
                        </span>
                      </div>
                      <div className="pb-attempt-actions">
                        <button
                          type="button"
                          className="pb-link"
                          onClick={() =>
                            navigate(`/practice/exam/${a.id}`)
                          }
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          className="pb-link danger"
                          onClick={() => void removeAttempt(a.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>
      )}

      {/* Hidden OCR inputs */}
      <input
        ref={scanQRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        onChange={(e) => {
          const q = e.target.files
          const s = scanSRef.current?.files ?? null
          void onScanScreenshots(q, s)
          e.target.value = ''
        }}
      />
      <input
        ref={scanSRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
      />

      {toolsOpen ? (
        <section className="pb-panel pb-tools" aria-label="Import tools">
          <div className="pb-tools-head">
            <h3>Import &amp; seed tools</h3>
            <button
              type="button"
              className="pb-link"
              onClick={() => setToolsOpen(false)}
            >
              Hide
            </button>
          </div>
          <p className="pb-lede">
            Active ingest topic:{' '}
            <strong>
              {TOPICS.find((t) => t.id === ingestTopicId)?.title ?? 'none'}
            </strong>
            . Pick a topic card first for OCR / photo save.
          </p>
          {ocrBusy ? <p className="pb-lede">{ocrLabel}</p> : null}
          {scanPreview ? (
            <pre className="pb-scan-preview">{scanPreview.slice(0, 4000)}</pre>
          ) : null}

          <div className="pi-filters">
            <label>
              Exam tag for new questions
              <input
                value={ingestExam}
                placeholder="e.g. IBPS PO"
                list="pi-exam-tags"
                onChange={(e) => setIngestExam(e.target.value)}
              />
              <datalist id="pi-exam-tags">
                {examOptions.exams
                  .filter(([e]) => e !== UNKNOWN_TAG)
                  .map(([e]) => (
                    <option key={e} value={e} />
                  ))}
              </datalist>
            </label>
            <label>
              Year
              <input
                value={ingestYear}
                inputMode="numeric"
                maxLength={4}
                placeholder="2025"
                onChange={(e) => setIngestYear(e.target.value.replace(/\D/g, ''))}
              />
            </label>
          </div>

          <div className="pb-tools-grid">
            <label className="pb-file">
              Solution screenshots (optional)
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => {
                  /* kept for next OCR run via scanSRef sync */
                  if (scanSRef.current && e.target.files) {
                    const dt = new DataTransfer()
                    Array.from(e.target.files).forEach((f) => dt.items.add(f))
                    scanSRef.current.files = dt.files
                  }
                }}
              />
            </label>
            <label className="pb-file">
              Photo batch
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={uploading}
                onChange={(e) => void onPickBulk(e.target.files)}
              />
            </label>
          </div>

          {drafts.length > 0 ? (
            <>
              <ul className="pb-draft-list">
                {drafts.map((d, i) => (
                  <li key={d.localId} className="pb-draft-card">
                    <img src={d.imageDataUrl} alt="" />
                    <div>
                      <strong>Q{i + 1}</strong>
                      <label>
                        Answer
                        <select
                          value={d.answerKey}
                          onChange={(e) =>
                            updateDraft(d.localId, {
                              answerKey: e.target.value as AnswerKey,
                            })
                          }
                        >
                          {ANSWER_KEYS.map((k) => (
                            <option key={k} value={k}>
                              {k}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Note
                        <input
                          value={d.prompt}
                          onChange={(e) =>
                            updateDraft(d.localId, { prompt: e.target.value })
                          }
                        />
                      </label>
                      <label>
                        Solution photo
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) =>
                            void onPickSolution(
                              d.localId,
                              e.target.files?.[0] ?? null,
                            )
                          }
                        />
                      </label>
                    </div>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="pb-btn primary"
                disabled={busy}
                onClick={() => void onSaveAll()}
              >
                Save {drafts.length} to bank
              </button>
            </>
          ) : null}

          {selectedPool.length > 0 && selectedIds.length === 1 ? (
            <ul className="pb-q-list">
              {selectedPool.slice(0, 40).map((q, i) => (
                <li key={q.id}>
                  <span>
                    {i + 1}. {q.stem?.slice(0, 80) || q.prompt || q.id} ·{' '}
                    <strong>{q.answerKey}</strong>
                  </span>
                  <button
                    type="button"
                    className="pb-link danger"
                    onClick={() => void removeQuestion(q.id)}
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : (
        <button
          type="button"
          className="pb-link pb-tools-toggle"
          onClick={() => setToolsOpen(true)}
        >
          Show import &amp; seed tools
        </button>
      )}
    </div>
  )
}
