/**
 * Firebase notes sync — text + linkage metadata (YouTube / PDF sourceRefs).
 * Image dataURLs stay in IndexedDB; cloud stores placeholders so links survive devices.
 */

import {
  collection,
  doc,
  getDocs,
  setDoc,
  serverTimestamp,
  type Firestore,
} from 'firebase/firestore'
import { getFirebaseDb } from '../lib/firebase'
import { getCloudUser } from '../lib/cloudSync'
import {
  normalizeVideoNote,
  type NoteSourceRef,
  type VideoNoteBlock,
  type VideoNoteEntry,
  type VideoNoteImage,
} from './videoNotes'
import { listVideoNotes, putVideoNotesBulk } from './videoNotesDb'

export type CloudNoteDoc = {
  id: string
  videoId: string
  libraryVideoId?: string
  section: string
  body: string
  timestampSec?: number
  /** Text blocks + image stubs (no dataUrl payload) */
  blocks?: VideoNoteBlock[]
  /** Empty on cloud — images remain local / optional later Storage */
  images: VideoNoteImage[]
  topicIds?: string[]
  fontPreset?: VideoNoteEntry['fontPreset']
  schemaVersion?: number
  kind?: VideoNoteEntry['kind']
  starred?: boolean
  pinned?: boolean
  tags?: string[]
  archived?: boolean
  trashedAt?: string | null
  lastViewedAt?: string
  titleOverride?: string
  notebookId?: string | null
  chapterId?: string | null
  linkedNoteIds?: string[]
  sourceRefs?: NoteSourceRef[]
  revision?: VideoNoteEntry['revision']
  recallHistory?: VideoNoteEntry['recallHistory']
  studySessions?: string[]
  createdAt: string
  updatedAt: string
  deleted?: boolean
}

let notesSaveTimer: ReturnType<typeof setTimeout> | null = null

function stripImagePayload(img: VideoNoteImage): VideoNoteImage {
  return {
    id: img.id,
    dataUrl: '',
    createdAt: img.createdAt,
    caption: img.caption,
    ink: img.ink,
  }
}

function cloudSafeBlocks(blocks?: VideoNoteBlock[]): VideoNoteBlock[] | undefined {
  if (!blocks?.length) return blocks
  return blocks.map((b) => {
    if (b.type === 'image') {
      return { ...b, image: stripImagePayload(b.image) }
    }
    return b
  })
}

export function toCloudNoteDoc(note: VideoNoteEntry): CloudNoteDoc {
  const n = normalizeVideoNote(note)
  return {
    id: n.id,
    videoId: n.videoId,
    libraryVideoId: n.libraryVideoId,
    section: n.section,
    body: n.body,
    timestampSec: n.timestampSec,
    blocks: cloudSafeBlocks(n.blocks),
    images: (n.images ?? []).map(stripImagePayload),
    topicIds: n.topicIds,
    fontPreset: n.fontPreset,
    schemaVersion: n.schemaVersion,
    kind: n.kind,
    starred: n.starred,
    pinned: n.pinned,
    tags: n.tags,
    archived: n.archived,
    trashedAt: n.trashedAt ?? null,
    lastViewedAt: n.lastViewedAt,
    titleOverride: n.titleOverride,
    notebookId: n.notebookId ?? null,
    chapterId: n.chapterId ?? null,
    linkedNoteIds: n.linkedNoteIds,
    sourceRefs: n.sourceRefs,
    revision: n.revision,
    recallHistory: n.recallHistory,
    studySessions: n.studySessions,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    deleted: false,
  }
}

/** Merge cloud text/linkage into local; keep local image bytes when cloud stubs them. */
export function mergeLocalAndCloudNote(
  local: VideoNoteEntry | undefined,
  cloud: CloudNoteDoc,
): VideoNoteEntry {
  const remote = normalizeVideoNote({
    ...cloud,
    images: Array.isArray(cloud.images) ? cloud.images : [],
    blocks: cloud.blocks,
  })

  if (!local) return remote

  const localNewer = local.updatedAt >= remote.updatedAt
  const prefer = localNewer ? local : remote
  const other = localNewer ? remote : local

  const localImages = new Map(
    (local.images ?? []).filter((i) => i.dataUrl).map((i) => [i.id, i]),
  )

  const images = (prefer.images ?? []).map((img) => {
    if (img.dataUrl) return img
    return localImages.get(img.id) ?? img
  })
  for (const [id, img] of localImages) {
    if (!images.some((i) => i.id === id)) images.push(img)
  }

  const blocks = prefer.blocks?.map((b) => {
    if (b.type !== 'image') return b
    if (b.image.dataUrl) return b
    const filled = localImages.get(b.image.id)
    return filled ? { ...b, image: filled } : b
  })

  const sourceRefs = [
    ...(prefer.sourceRefs ?? []),
    ...(other.sourceRefs ?? []),
  ]
  const seen = new Set<string>()
  const dedupedRefs = sourceRefs.filter((r) => {
    const key =
      r.type === 'youtube'
        ? `yt:${r.videoId}:${r.timestampSec ?? ''}`
        : `pdf:${r.docId}:${r.page ?? ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })

  return normalizeVideoNote({
    ...prefer,
    images,
    blocks,
    sourceRefs: dedupedRefs,
    libraryVideoId: prefer.libraryVideoId || other.libraryVideoId,
    linkedNoteIds: [
      ...new Set([
        ...(prefer.linkedNoteIds ?? []),
        ...(other.linkedNoteIds ?? []),
      ]),
    ],
    topicIds: [
      ...new Set([...(prefer.topicIds ?? []), ...(other.topicIds ?? [])]),
    ].slice(0, 8),
  })
}

function notesCol(db: Firestore, uid: string) {
  return collection(db, 'users', uid, 'notes')
}

export async function pushNotesToCloud(
  notes?: VideoNoteEntry[],
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const rows = notes ?? (await listVideoNotes())
  let n = 0
  for (const note of rows) {
    const payload = toCloudNoteDoc(note)
    await setDoc(doc(notesCol(db, uid), note.id), {
      ...payload,
      cloudUpdatedAt: serverTimestamp(),
    }, { merge: true })
    n += 1
  }
  return n
}

export async function pushOneNoteToCloud(note: VideoNoteEntry): Promise<void> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return
  await setDoc(
    doc(notesCol(db, uid), note.id),
    { ...toCloudNoteDoc(note), cloudUpdatedAt: serverTimestamp() },
    { merge: true },
  )
}

export function scheduleNotesCloudSave(note?: VideoNoteEntry) {
  if (!getCloudUser()) return
  if (notesSaveTimer) clearTimeout(notesSaveTimer)
  notesSaveTimer = setTimeout(() => {
    void (async () => {
      try {
        if (note) await pushOneNoteToCloud(note)
        else await pushNotesToCloud()
      } catch (e) {
        console.warn('Notes cloud sync failed', e)
      }
    })()
  }, 900)
}

export async function syncNotesFromCloud(): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const snap = await getDocs(notesCol(db, uid))
  if (snap.empty) return 0

  const local = await listVideoNotes()
  const localMap = new Map(local.map((n) => [n.id, n]))
  const merged: VideoNoteEntry[] = []
  let changed = 0

  for (const row of snap.docs) {
    const data = row.data() as CloudNoteDoc
    if (data.deleted) continue
    const cloud: CloudNoteDoc = { ...data, id: row.id }
    const next = mergeLocalAndCloudNote(localMap.get(row.id), cloud)
    const prev = localMap.get(row.id)
    if (
      !prev ||
      prev.updatedAt !== next.updatedAt ||
      JSON.stringify(prev.sourceRefs ?? []) !==
        JSON.stringify(next.sourceRefs ?? []) ||
      prev.libraryVideoId !== next.libraryVideoId ||
      prev.body !== next.body
    ) {
      changed += 1
    }
    merged.push(next)
    localMap.delete(row.id)
  }

  // Keep purely local notes that never hit cloud
  for (const leftover of localMap.values()) merged.push(leftover)

  if (changed > 0 || merged.length !== local.length) {
    await putVideoNotesBulk(merged)
  }
  return changed
}

/** Full reconcile: pull cloud → merge IDB → push local-newer back. */
export async function reconcileNotesCloud(): Promise<{
  pulled: number
  pushed: number
}> {
  const pulled = await syncNotesFromCloud()
  const pushed = await pushNotesToCloud()
  return { pulled, pushed }
}

/** @deprecated Prefer reconcileNotesCloud / pushNotesToCloud */
export async function pushNotesMetaToCloud(
  notes: VideoNoteEntry[],
): Promise<number> {
  return pushNotesToCloud(notes)
}
