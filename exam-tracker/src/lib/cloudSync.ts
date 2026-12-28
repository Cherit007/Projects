import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import { getFirebaseDb } from './firebase'
import type { AppState, ErrorEntry, MockScore } from '../hooks/useProgress'
import { mergeCutoffTargets, normalizeCutoffTargets } from '../utils/cutoffGap'
import { mergeExamGroups, normalizeExamGroups } from '../utils/examGroups'
import type { RevisionCard } from '../utils/spacedRepetition'
import {
  mergeVideoEntries,
  normalizeVideoEntries,
} from '../utils/videoLibrary'
import {
  mergeVideoQueues,
  normalizeVideoQueues,
} from '../utils/videoQueues'

let cloudUid: string | null = null
let saveTimer: ReturnType<typeof setTimeout> | null = null
let lastSavedJson = ''
/** True while login/sync pull is running — blocks debounced pushes of stale local. */
let cloudHydrating = false
/** Latest progress snapshot queued for cloud (avoid closed-over stale saves). */
let queuedState: AppState | null = null
let lifecycleBound = false

export function setCloudUser(uid: string | null) {
  cloudUid = uid
  if (!uid) {
    lastSavedJson = ''
    queuedState = null
  }
}

export function getCloudUser() {
  return cloudUid
}

/** Call around pull+merge so empty mobile localStorage cannot overwrite cloud mid-hydrate. */
export function beginCloudHydrate() {
  cloudHydrating = true
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
}

export function endCloudHydrate() {
  cloudHydrating = false
  // Resume any snapshot queued while pull was in flight
  if (queuedState && cloudUid) {
    scheduleCloudSave(queuedState)
  }
}

export function isCloudHydrating() {
  return cloudHydrating
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
}

function asBoolMap(v: unknown): Record<string, boolean> {
  if (!v || typeof v !== 'object') return {}
  const out: Record<string, boolean> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (val) out[k] = true
  }
  return out
}

function asRevisionMap(v: unknown): Record<string, RevisionCard> {
  if (!v || typeof v !== 'object') return {}
  const out: Record<string, RevisionCard> = {}
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object') continue
    const c = raw as Partial<RevisionCard>
    if (typeof c.due !== 'string') continue
    out[k] = {
      topicId: typeof c.topicId === 'string' ? c.topicId : k,
      due: c.due,
      interval: typeof c.interval === 'number' ? c.interval : 1,
      ease: typeof c.ease === 'number' ? c.ease : 2.5,
      reps: typeof c.reps === 'number' ? c.reps : 0,
    }
  }
  return out
}

export function normalizeCloudState(raw: unknown): AppState | null {
  if (!raw || typeof raw !== 'object') return null
  const p = raw as Partial<AppState>
  return {
    completed: asBoolMap(p.completed),
    starred: asStringArray(p.starred),
    deprioritized: asStringArray(p.deprioritized),
    roadmapIgnored: asStringArray(p.roadmapIgnored),
    studyLog: Array.isArray(p.studyLog) ? p.studyLog : [],
    mockScores: Array.isArray(p.mockScores) ? (p.mockScores as MockScore[]) : [],
    errorLog: Array.isArray(p.errorLog) ? (p.errorLog as ErrorEntry[]) : [],
    revision: asRevisionMap(p.revision),
    mastery:
      p.mastery && typeof p.mastery === 'object'
        ? (Object.fromEntries(
            Object.entries(p.mastery as Record<string, unknown>).filter(
              ([, v]) =>
                v === 'learning' || v === 'practiced' || v === 'mastered',
            ),
          ) as AppState['mastery'])
        : {},
    focusExamId: typeof p.focusExamId === 'string' ? p.focusExamId : null,
    focusTopicId: typeof p.focusTopicId === 'string' ? p.focusTopicId : null,
    checkInDoneDate:
      typeof p.checkInDoneDate === 'string' ? p.checkInDoneDate : null,
    lastDigestAt: typeof p.lastDigestAt === 'string' ? p.lastDigestAt : null,
    remindersEnabled: !!p.remindersEnabled,
    docs: asBoolMap(p.docs),
    examGroups: normalizeExamGroups(p.examGroups),
    videoLibrary: normalizeVideoEntries(p.videoLibrary),
    videoQueues: normalizeVideoQueues(p.videoQueues),
    cutoffTargets: normalizeCutoffTargets(p.cutoffTargets),
  }
}

/** Prefer union of progress; keep richer logs by id. */
export function mergeAppState(local: AppState, cloud: AppState): AppState {
  const completed = { ...cloud.completed, ...local.completed }
  const docs = { ...cloud.docs, ...local.docs }

  const starred = [...new Set([...cloud.starred, ...local.starred])]
  const deprioritized = [...new Set([...cloud.deprioritized, ...local.deprioritized])].filter(
    (id) => !starred.includes(id),
  )
  const roadmapIgnored = [
    ...new Set([...cloud.roadmapIgnored, ...local.roadmapIgnored]),
  ].filter((id) => starred.includes(id))

  const studyMap = new Map<string, AppState['studyLog'][number]>()
  for (const e of [...cloud.studyLog, ...local.studyLog]) studyMap.set(e.id, e)
  const mockMap = new Map<string, AppState['mockScores'][number]>()
  for (const e of [...cloud.mockScores, ...local.mockScores]) mockMap.set(e.id, e)
  const errorMap = new Map<string, AppState['errorLog'][number]>()
  for (const e of [...cloud.errorLog, ...local.errorLog]) errorMap.set(e.id, e)

  const revision: Record<string, RevisionCard> = { ...cloud.revision }
  for (const [id, card] of Object.entries(local.revision)) {
    const other = revision[id]
    if (!other || card.due > other.due || card.reps >= other.reps) {
      revision[id] = card
    }
  }

  const masteryRank = { learning: 1, practiced: 2, mastered: 3 } as const
  const mastery: AppState['mastery'] = { ...cloud.mastery }
  for (const [id, level] of Object.entries(local.mastery)) {
    const other = mastery[id]
    if (!other || masteryRank[level] >= masteryRank[other]) {
      mastery[id] = level
    }
  }

  return {
    completed,
    starred,
    deprioritized,
    roadmapIgnored,
    studyLog: [...studyMap.values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 200),
    mockScores: [...mockMap.values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 200),
    errorLog: [...errorMap.values()]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 300),
    revision,
    mastery,
    focusExamId: local.focusExamId ?? cloud.focusExamId,
    focusTopicId: local.focusTopicId ?? cloud.focusTopicId,
    checkInDoneDate: local.checkInDoneDate ?? cloud.checkInDoneDate,
    lastDigestAt: local.lastDigestAt ?? cloud.lastDigestAt,
    remindersEnabled: local.remindersEnabled || cloud.remindersEnabled,
    docs,
    examGroups: mergeExamGroups(local.examGroups, cloud.examGroups),
    videoLibrary: mergeVideoEntries(local.videoLibrary, cloud.videoLibrary),
    videoQueues: mergeVideoQueues(local.videoQueues, cloud.videoQueues),
    cutoffTargets: mergeCutoffTargets(local.cutoffTargets ?? {}, cloud.cutoffTargets ?? {}),
  }
}

export async function pullCloudState(uid: string): Promise<AppState | null> {
  const db = getFirebaseDb()
  if (!db) return null
  const snap = await getDoc(doc(db, 'users', uid))
  if (!snap.exists()) return null
  const data = snap.data()
  return normalizeCloudState(data.app ?? data)
}

/** Firestore rejects `undefined` anywhere; JSON.stringify would hide them. */
function stripUndefinedDeep<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as T
  }
  // Preserve FieldValue / Timestamp sentinels
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return value
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue
    out[k] = stripUndefinedDeep(v)
  }
  return out as T
}

export async function pushCloudState(
  uid: string,
  state: AppState,
  meta?: { email?: string | null; displayName?: string | null },
): Promise<void> {
  const db = getFirebaseDb()
  if (!db) return
  // Normalize so videoLibrary optional fields are consistent, then drop undefined
  const cleaned = stripUndefinedDeep(normalizeCloudState(state) ?? state)
  const json = JSON.stringify(cleaned)
  // Same progress payload — skip write (even when login passes email/name)
  if (json === lastSavedJson) return
  await setDoc(
    doc(db, 'users', uid),
    stripUndefinedDeep({
      app: cleaned,
      ...(meta?.email ? { email: meta.email } : {}),
      ...(meta?.displayName ? { displayName: meta.displayName } : {}),
      updatedAt: serverTimestamp(),
    }),
    { merge: true },
  )
  lastSavedJson = json
}

export function scheduleCloudSave(state: AppState) {
  if (!cloudUid) return
  // During hydrate, keep the newest snapshot but do not push until merge finishes
  queuedState = state
  if (cloudHydrating) return
  if (saveTimer) clearTimeout(saveTimer)
  const uid = cloudUid
  saveTimer = setTimeout(() => {
    const next = queuedState
    if (!next || !cloudUid) return
    void pushCloudState(uid, next).catch((err) => {
      console.warn('Cloud sync failed', err)
    })
  }, 700)
}

/** Adopt state written by another window so a later flush can't restore stale data. */
export function adoptExternalCloudState(state: AppState) {
  if (queuedState) queuedState = state
}

export async function flushCloudSave(
  state: AppState,
  meta?: { email?: string | null; displayName?: string | null },
) {
  if (!cloudUid) return
  if (saveTimer) {
    clearTimeout(saveTimer)
    saveTimer = null
  }
  queuedState = state
  await pushCloudState(cloudUid, state, meta)
}

/**
 * Flush pending progress when mobile Chrome backgrounds the tab
 * (debounced saves otherwise die with the page).
 */
export function bindCloudSaveLifecycle(getState: () => AppState) {
  if (typeof window === 'undefined' || lifecycleBound) return
  lifecycleBound = true
  const flush = () => {
    if (!cloudUid || cloudHydrating) return
    const state = queuedState ?? getState()
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    void pushCloudState(cloudUid, state).catch(() => undefined)
  }
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })
}
