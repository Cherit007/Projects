import { useCallback, useEffect, useMemo, useState } from 'react'
import { onCloudReconciled } from '../lib/cloudEvents'
import { isRetiredCatalogQuestion } from '../data/gaganCatalogMeta'
import { TOPICS } from '../data/topics'
import { buildSimulationAttempt, type SimulationTemplate } from '../utils/examSimulation'
import {
  DEFAULT_PRACTICE_CONFIG,
  emptyAttemptState,
  newId,
  pickQuestions,
  type AnswerKey,
  type BankQuestion,
  type PracticeAttempt,
  type PracticeConfig,
} from '../utils/questionBank'
import {
  deleteAttempt,
  deleteQuestion,
  getAttempt,
  getQuestionsByIds,
  listAttempts,
  listQuestions,
  putAttempt,
  putQuestion,
  putQuestions,
} from '../utils/questionBankDb'
import {
  pullCatalogQbank,
  type CatalogPullResult,
} from '../utils/qbankCatalogSync'
import {
  ensureQuestionImages,
  scheduleQbankCloudSave,
} from '../utils/qbankCloudSync'

type AddInput = {
  topicId: string
  imageDataUrl: string
  answerKey: AnswerKey
  prompt?: string
  stem?: string
  options?: Partial<Record<AnswerKey, string>>
  explanation?: string
  solutionImageDataUrl?: string
  source?: BankQuestion['source']
  difficulty?: BankQuestion['difficulty']
  examTag?: string
  examYear?: number
}

export function useQuestionBank() {
  const [allQuestions, setQuestions] = useState<BankQuestion[]>([])
  const questions = useMemo(
    () => allQuestions.filter((q) => !isRetiredCatalogQuestion(q.id)),
    [allQuestions],
  )
  const [attempts, setAttempts] = useState<PracticeAttempt[]>([])
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    const [qs, as] = await Promise.all([listQuestions(), listAttempts()])
    setQuestions(qs)
    setAttempts(as)
  }, [])

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        // Shared catalog lives in Firestore; pull when signed in.
        // Offline / signed-out still uses whatever is already in IndexedDB.
        await pullCatalogQbank()
        if (cancelled) return
        await refresh()
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Failed to load question bank')
        }
      } finally {
        if (!cancelled) setReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [refresh])

  useEffect(() => {
    return onCloudReconciled(() => {
      void (async () => {
        try {
          await pullCatalogQbank()
        } catch {
          /* ignore — user bank still usable */
        }
        await refresh().catch(() => undefined)
      })()
    })
  }, [refresh])

  const countsByTopic = useMemo(() => {
    const map = new Map<string, number>()
    for (const q of questions) {
      map.set(q.topicId, (map.get(q.topicId) ?? 0) + 1)
    }
    return map
  }, [questions])

  const addQuestion = useCallback(async (input: AddInput) => {
    const now = new Date().toISOString()
    const q: BankQuestion = {
      id: newId('q'),
      topicId: input.topicId,
      imageDataUrl: input.imageDataUrl,
      answerKey: input.answerKey,
      prompt: input.prompt?.trim() || undefined,
      stem: input.stem?.trim() || undefined,
      options: input.options,
      explanation: input.explanation?.trim() || undefined,
      solutionImageDataUrl: input.solutionImageDataUrl,
      source: input.source,
      difficulty: input.difficulty,
      examTag: input.examTag?.trim() || undefined,
      examYear: input.examYear || undefined,
      createdAt: now,
      updatedAt: now,
    }
    await putQuestion(q)
    setQuestions((prev) => [q, ...prev])
    scheduleQbankCloudSave()
    return q
  }, [])

  const addQuestions = useCallback(async (inputs: AddInput[]) => {
    if (!inputs.length) return [] as BankQuestion[]
    const now = new Date().toISOString()
    const created: BankQuestion[] = inputs.map((input) => ({
      id: newId('q'),
      topicId: input.topicId,
      imageDataUrl: input.imageDataUrl,
      answerKey: input.answerKey,
      prompt: input.prompt?.trim() || undefined,
      stem: input.stem?.trim() || undefined,
      options: input.options,
      explanation: input.explanation?.trim() || undefined,
      solutionImageDataUrl: input.solutionImageDataUrl,
      source: input.source,
      difficulty: input.difficulty,
      examTag: input.examTag?.trim() || undefined,
      examYear: input.examYear || undefined,
      createdAt: now,
      updatedAt: now,
    }))
    await putQuestions(created)
    setQuestions((prev) => [...created, ...prev])
    scheduleQbankCloudSave()
    return created
  }, [])

  const removeQuestion = useCallback(async (id: string) => {
    await deleteQuestion(id)
    setQuestions((prev) => prev.filter((q) => q.id !== id))
    scheduleQbankCloudSave()
  }, [])

  const syncCatalogBank = useCallback(async (): Promise<CatalogPullResult> => {
    const result = await pullCatalogQbank()
    if (result.added > 0 || result.updated > 0) await refresh()
    return result
  }, [refresh])

  const startAttempt = useCallback(
    async (
      topicId: string,
      configPartial?: Partial<PracticeConfig>,
      opts?: {
        topicIds?: string[]
        title?: string
        /** When set, only these bank question ids are eligible for the drill. */
        poolQuestionIds?: string[]
      },
    ) => {
      const config: PracticeConfig = {
        ...DEFAULT_PRACTICE_CONFIG,
        ...configPartial,
      }
      const ids = opts?.topicIds?.length ? opts.topicIds : [topicId]
      const idSet = new Set(ids)
      // Refresh catalog from Firebase before sampling (when signed in)
      try {
        await pullCatalogQbank()
      } catch {
        /* use IDB cache */
      }
      const latest = await listQuestions()
      let pool = latest.filter(
        (q) => idSet.has(q.topicId) && !isRetiredCatalogQuestion(q.id),
      )
      if (opts?.poolQuestionIds?.length) {
        const allow = new Set(opts.poolQuestionIds)
        pool = pool.filter((q) => allow.has(q.id))
      }
      if (!pool.length) {
        throw new Error(
          'No questions in this topic yet. Sign in to pull the shared bank from Firebase, or upload your own.',
        )
      }
      const picked = pickQuestions(pool, config.questionCount, config.shuffle)
      if (!picked.length) throw new Error('Could not pick questions')
      const started = new Date()
      const ends = new Date(started.getTime() + config.durationSec * 1000)
      const answers: PracticeAttempt['answers'] = {}
      for (const q of picked) answers[q.id] = emptyAttemptState()
      const topic = TOPICS.find((t) => t.id === topicId)
      const attempt: PracticeAttempt = {
        id: newId('att'),
        topicId: ids.length === 1 ? topicId : `multi:${ids.join('+')}`,
        topicTitle:
          opts?.title ??
          (ids.length === 1
            ? (topic?.title ?? topicId)
            : `Mixed · ${ids.length} topics`),
        config: {
          ...config,
          questionCount: picked.length,
        },
        questionIds: picked.map((q) => q.id),
        answers,
        startedAt: started.toISOString(),
        endsAt: ends.toISOString(),
        status: 'in_progress',
      }
      await putAttempt(attempt)
      setAttempts((prev) => [attempt, ...prev])
      scheduleQbankCloudSave()
      return attempt
    },
    [],
  )

  const startSimulation = useCallback(async (template: SimulationTemplate) => {
    try {
      await pullCatalogQbank()
    } catch {
      /* use IDB cache */
    }
    const [latest, past] = await Promise.all([listQuestions(), listAttempts()])
    const seen = new Set(past.flatMap((a) => a.questionIds))
    const attempt = buildSimulationAttempt(template, latest, seen)
    await putAttempt(attempt)
    setAttempts((prev) => [attempt, ...prev])
    scheduleQbankCloudSave()
    return attempt
  }, [])

  const saveAttempt = useCallback(async (attempt: PracticeAttempt) => {
    await putAttempt(attempt)
    setAttempts((prev) => {
      const i = prev.findIndex((a) => a.id === attempt.id)
      if (i < 0) return [attempt, ...prev]
      const next = [...prev]
      next[i] = attempt
      return next
    })
    scheduleQbankCloudSave()
  }, [])

  const loadAttemptBundle = useCallback(async (attemptId: string) => {
    const attempt = await getAttempt(attemptId)
    if (!attempt) return null
    const qs = await getQuestionsByIds(attempt.questionIds)
    // Hydrate only this attempt's images (not the whole bank on Sync)
    return { attempt, questions: await ensureQuestionImages(qs) }
  }, [])

  const removeAttempt = useCallback(async (id: string) => {
    await deleteAttempt(id)
    setAttempts((prev) => prev.filter((a) => a.id !== id))
  }, [])

  return {
    ready,
    error,
    questions,
    /** Includes retired questions still referenced by past attempts. */
    scoringQuestions: allQuestions,
    attempts,
    countsByTopic,
    addQuestion,
    addQuestions,
    removeQuestion,
    startAttempt,
    startSimulation,
    saveAttempt,
    loadAttemptBundle,
    removeAttempt,
    refresh,
    syncCatalogBank,
  }
}
