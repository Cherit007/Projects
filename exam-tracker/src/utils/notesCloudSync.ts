/**
 * Firebase notes sync (text + linkage) + Appwrite Storage for screenshots.
 * Firestore keeps markdown blocks and image stubs; image bytes live in Appwrite.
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
  downloadNoteImageFromAppwrite,
  isAppwriteNoteImagesConfigured,
  parseAppwriteStoragePath,
  uploadNoteImageToAppwrite,
} from '../lib/appwriteNoteImages'
import {
  downloadNoteImageFromDrive,
  isDriveCircuitOpen,
  isGdriveOrAppwritePath,
  parseGdriveStoragePath,
  uploadNoteImageToDrive,
} from '../lib/googleDriveStorage'
import {
  normalizeVideoNote,
  type NoteSourceRef,
  type VideoNoteBlock,
  type VideoNoteEntry,
  type VideoNoteImage,
} from './videoNotes'
import { listVideoNotes, putVideoNote, putVideoNotesBulk } from './videoNotesDb'

export type CloudNoteDoc = {
  id: string
  videoId: string
  libraryVideoId?: string
  section: string
  body: string
  timestampSec?: number
  /** Text blocks + image stubs (dataUrl empty; storagePath set when uploaded) */
  blocks?: VideoNoteBlock[]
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
/** Note ids waiting for cloud push — cleared timer must not drop siblings. */
const pendingCloudNoteIds = new Set<string>()
const pendingCloudDeletes = new Set<string>()

/** Firestore rejects `undefined` anywhere in the payload. */
function stripUndefinedDeep<T>(value: T): T {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as T
  }
  // Never walk FieldValue / Timestamp / Date — Object.entries corrupts them
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return value
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue
    out[k] = stripUndefinedDeep(v)
  }
  return out as T
}

function stripImagePayload(
  img: VideoNoteImage,
  storagePath?: string,
): VideoNoteImage {
  const path = storagePath || img.storagePath
  return {
    id: img.id,
    dataUrl: '',
    createdAt: img.createdAt,
    ...(img.caption ? { caption: img.caption } : {}),
    ...(img.ink ? { ink: img.ink } : {}),
    ...(path ? { storagePath: path } : {}),
  }
}

/** Unique images from legacy `images[]` and interleaved blocks. */
function collectNoteImages(note: VideoNoteEntry): VideoNoteImage[] {
  const map = new Map<string, VideoNoteImage>()
  for (const img of note.images ?? []) {
    if (img?.id) map.set(img.id, img)
  }
  for (const b of note.blocks ?? []) {
    if (b.type === 'image' && b.image?.id) {
      const prev = map.get(b.image.id)
      if (!prev || (!prev.dataUrl && b.image.dataUrl)) {
        map.set(b.image.id, b.image)
      }
    }
    if (b.type === 'qa') {
      for (const img of [b.qa.questionImage, b.qa.answerImage]) {
        if (!img?.id) continue
        const prev = map.get(img.id)
        if (!prev || (!prev.dataUrl && img.dataUrl)) {
          map.set(img.id, img)
        }
      }
    }
  }
  return [...map.values()]
}

function applyImageMap(
  note: VideoNoteEntry,
  byId: Map<string, VideoNoteImage>,
): VideoNoteEntry {
  const images = (note.images ?? []).map((img) => byId.get(img.id) ?? img)
  for (const [id, img] of byId) {
    if (!images.some((i) => i.id === id)) images.push(img)
  }
  const blocks = note.blocks?.map((b) => {
    if (b.type === 'image') {
      const filled = byId.get(b.image.id)
      return filled ? { ...b, image: filled } : b
    }
    if (b.type === 'qa') {
      const qImg = b.qa.questionImage
        ? byId.get(b.qa.questionImage.id) ?? b.qa.questionImage
        : undefined
      const aImg = b.qa.answerImage
        ? byId.get(b.qa.answerImage.id) ?? b.qa.answerImage
        : undefined
      return {
        ...b,
        qa: {
          ...b.qa,
          ...(qImg ? { questionImage: qImg } : {}),
          ...(aImg ? { answerImage: aImg } : {}),
        },
      }
    }
    return b
  })
  return normalizeVideoNote({ ...note, images, blocks })
}

async function uploadNoteImage(
  img: VideoNoteImage,
): Promise<string | undefined> {
  if (isGdriveOrAppwritePath(img.storagePath)) return img.storagePath
  if (!img.dataUrl?.startsWith('data:')) return img.storagePath
  // Prefer Google Drive when available; skip if circuit open / no token
  if (!isDriveCircuitOpen()) {
    try {
      return await uploadNoteImageToDrive(img.id, img.dataUrl)
    } catch (e) {
      console.warn('Google Drive note image upload failed', img.id, e)
    }
  }
  if (!isAppwriteNoteImagesConfigured()) {
    return img.storagePath
  }
  try {
    return await uploadNoteImageToAppwrite(img.id, img.dataUrl)
  } catch (e) {
    console.warn('Appwrite note image upload failed', img.id, e)
    return img.storagePath
  }
}

async function downloadNoteImage(path: string | undefined): Promise<string> {
  if (!path) return ''
  if (parseGdriveStoragePath(path)) {
    try {
      return await downloadNoteImageFromDrive(path)
    } catch {
      return ''
    }
  }
  // Legacy Appwrite refs still hydrate
  if (!parseAppwriteStoragePath(path)) return ''
  if (!isAppwriteNoteImagesConfigured()) return ''
  try {
    return await downloadNoteImageFromAppwrite(path)
  } catch {
    return ''
  }
}

async function cloudSafeNote(note: VideoNoteEntry): Promise<CloudNoteDoc> {
  const n = normalizeVideoNote(note)
  const uploaded = new Map<string, VideoNoteImage>()
  const imgs = collectNoteImages(n)
  // Bounded parallel Drive uploads — never flood (matches hydrate concurrency)
  const CONCURRENCY = 2
  for (let i = 0; i < imgs.length; i += CONCURRENCY) {
    const chunk = imgs.slice(i, i + CONCURRENCY)
    await Promise.all(
      chunk.map(async (img) => {
        const storagePath = await uploadNoteImage(img)
        uploaded.set(
          img.id,
          stripImagePayload(
            { ...img, storagePath: storagePath || img.storagePath },
            storagePath,
          ),
        )
      }),
    )
  }

  const blocks = n.blocks?.map((b) => {
    if (b.type === 'image') {
      const stub = uploaded.get(b.image.id)
      return stub
        ? { ...b, image: stub }
        : { ...b, image: stripImagePayload(b.image) }
    }
    if (b.type === 'qa') {
      return {
        ...b,
        qa: {
          question: b.qa.question,
          answer: b.qa.answer,
          ...(b.qa.description ? { description: b.qa.description } : {}),
          ...(b.qa.questionImage
            ? {
                questionImage:
                  uploaded.get(b.qa.questionImage.id) ??
                  stripImagePayload(b.qa.questionImage),
              }
            : {}),
          ...(b.qa.answerImage
            ? {
                answerImage:
                  uploaded.get(b.qa.answerImage.id) ??
                  stripImagePayload(b.qa.answerImage),
              }
            : {}),
        },
      }
    }
    return b
  })

  return stripUndefinedDeep({
    id: n.id,
    videoId: n.videoId,
    libraryVideoId: n.libraryVideoId,
    section: n.section,
    body: n.body,
    ...(typeof n.timestampSec === 'number' ? { timestampSec: n.timestampSec } : {}),
    blocks,
    images: [...uploaded.values()],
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
  })
}

/** @deprecated kept for callers that only need stubs without upload */
export function toCloudNoteDoc(note: VideoNoteEntry): CloudNoteDoc {
  const n = normalizeVideoNote(note)
  const images = collectNoteImages(n).map((img) => stripImagePayload(img))
  const byId = new Map(images.map((i) => [i.id, i]))
  return {
    id: n.id,
    videoId: n.videoId,
    libraryVideoId: n.libraryVideoId,
    section: n.section,
    body: n.body,
    timestampSec: n.timestampSec,
    blocks: n.blocks?.map((b) =>
      b.type === 'image'
        ? { ...b, image: byId.get(b.image.id) ?? stripImagePayload(b.image) }
        : b,
    ),
    images,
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
    collectNoteImages(local)
      .filter((i) => i.dataUrl || i.storagePath)
      .map((i) => [i.id, i]),
  )
  const remoteImages = new Map(
    collectNoteImages(remote).map((i) => [i.id, i]),
  )

  const byId = new Map<string, VideoNoteImage>()
  for (const id of new Set([...localImages.keys(), ...remoteImages.keys()])) {
    const loc = localImages.get(id)
    const rem = remoteImages.get(id)
    const base = (localNewer ? loc : rem) ?? loc ?? rem!
    const dataUrl = loc?.dataUrl || rem?.dataUrl || ''
    const storagePath = rem?.storagePath || loc?.storagePath
    byId.set(id, {
      ...base,
      dataUrl,
      storagePath,
      ink: base.ink ?? loc?.ink ?? rem?.ink,
      caption: base.caption ?? loc?.caption ?? rem?.caption,
    })
  }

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

  return applyImageMap(
    normalizeVideoNote({
      ...prefer,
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
    }),
    byId,
  )
}

/**
 * Download stubbed screenshots. Bulk sync should pass `lazy: true` so mobile
 * only pulls note text — images load when the note is opened.
 */
export async function hydrateNoteImages(
  note: VideoNoteEntry,
  opts?: { lazy?: boolean },
): Promise<VideoNoteEntry> {
  if (opts?.lazy) return note
  const imgs = collectNoteImages(note)
  if (
    !imgs.some(
      (i) =>
        !i.dataUrl?.startsWith('data:') &&
        (parseGdriveStoragePath(i.storagePath) ||
          parseAppwriteStoragePath(i.storagePath)),
    )
  ) {
    return note
  }

  const byId = new Map<string, VideoNoteImage>()
  // Cap concurrent Drive/Appwrite downloads — phones OOM / rate-limit otherwise
  const pending = imgs.filter(
    (i) =>
      !i.dataUrl?.startsWith('data:') && isGdriveOrAppwritePath(i.storagePath),
  )
  for (const img of imgs) {
    if (
      img.dataUrl?.startsWith('data:') ||
      !isGdriveOrAppwritePath(img.storagePath)
    ) {
      byId.set(img.id, img)
    }
  }
  const CONCURRENCY = 2
  for (let i = 0; i < pending.length; i += CONCURRENCY) {
    const chunk = pending.slice(i, i + CONCURRENCY)
    await Promise.all(
      chunk.map(async (img) => {
        const dataUrl = await downloadNoteImage(img.storagePath)
        byId.set(img.id, dataUrl ? { ...img, dataUrl } : img)
      }),
    )
  }
  return applyImageMap(note, byId)
}

/** Pull screenshot bytes for one open note and persist into IDB. */
export async function ensureNoteImagesReady(
  note: VideoNoteEntry,
): Promise<VideoNoteEntry> {
  const hydrated = await hydrateNoteImages(note)
  const before = collectNoteImages(note)
  const after = collectNoteImages(hydrated)
  const changed = after.some((img, i) => {
    const prev = before.find((p) => p.id === img.id) ?? before[i]
    return Boolean(img.dataUrl?.startsWith('data:')) && !prev?.dataUrl?.startsWith('data:')
  })
  if (changed) {
    try {
      await putVideoNote(hydrated)
    } catch (e) {
      console.warn('Could not persist hydrated note images', e)
    }
  }
  return hydrated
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
    const payload = await cloudSafeNote(note)
    await setDoc(
      doc(notesCol(db, uid), note.id),
      stripUndefinedDeep({
        ...payload,
        cloudUpdatedAt: serverTimestamp(),
      }),
      { merge: true },
    )
    try {
      await rememberUploadedPaths(note, payload)
    } catch (e) {
      console.warn('Could not persist Appwrite storage paths locally', e)
    }
    n += 1
  }
  return n
}

/** Persist Appwrite storagePath stubs back into IndexedDB so we don't re-upload. */
async function rememberUploadedPaths(
  note: VideoNoteEntry,
  payload: CloudNoteDoc,
): Promise<void> {
  const pathById = new Map(
    (payload.images ?? [])
      .filter((i) => i.storagePath)
      .map((i) => [i.id, i.storagePath!]),
  )
  if (!pathById.size) return
  // Prefer latest IDB row so a concurrent edit is not clobbered
  const latest =
    (await listVideoNotes()).find((n) => n.id === note.id) ?? note
  const local = collectNoteImages(latest)
  let changed = false
  const byId = new Map<string, VideoNoteImage>()
  for (const img of local) {
    const storagePath = pathById.get(img.id) || img.storagePath
    if (storagePath && storagePath !== img.storagePath) changed = true
    byId.set(img.id, { ...img, storagePath })
  }
  // Paths from payload that local somehow missed (block-only images)
  for (const [id, storagePath] of pathById) {
    if (byId.has(id)) continue
    changed = true
    byId.set(id, {
      id,
      dataUrl: '',
      createdAt: latest.updatedAt,
      storagePath,
    })
  }
  if (!changed) return
  const next = applyImageMap(latest, byId)
  await putVideoNote(next)
}

export async function pushOneNoteToCloud(note: VideoNoteEntry): Promise<void> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return
  const payload = await cloudSafeNote(note)
  await setDoc(
    doc(notesCol(db, uid), note.id),
    stripUndefinedDeep({ ...payload, cloudUpdatedAt: serverTimestamp() }),
    { merge: true },
  )
  try {
    await rememberUploadedPaths(note, payload)
  } catch (e) {
    console.warn('Could not persist Appwrite storage paths locally', e)
  }
}

export function scheduleNotesCloudSave(note?: VideoNoteEntry) {
  if (!getCloudUser()) return
  if (note?.id) pendingCloudNoteIds.add(note.id)
  if (notesSaveTimer) clearTimeout(notesSaveTimer)
  notesSaveTimer = setTimeout(() => {
    void (async () => {
      const ids = [...pendingCloudNoteIds]
      const deletes = [...pendingCloudDeletes]
      pendingCloudNoteIds.clear()
      pendingCloudDeletes.clear()
      try {
        for (const id of deletes) {
          await tombstoneNoteInCloud(id)
        }
        if (!ids.length) return
        const all = await listVideoNotes()
        const byId = new Map(all.map((n) => [n.id, n]))
        for (const id of ids) {
          const row = byId.get(id)
          if (row) await pushOneNoteToCloud(row)
        }
      } catch (e) {
        // Re-queue failed ids so the next edit/reconcile retries
        for (const id of ids) pendingCloudNoteIds.add(id)
        for (const id of deletes) pendingCloudDeletes.add(id)
        console.warn('Notes cloud sync failed', e)
      }
    })()
  }, 900)
}

/** Hard-delete tombstone so cloud sync does not resurrect the note. */
export async function tombstoneNoteInCloud(noteId: string): Promise<void> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return
  await setDoc(
    doc(notesCol(db, uid), noteId),
    {
      id: noteId,
      deleted: true,
      updatedAt: new Date().toISOString(),
      cloudUpdatedAt: serverTimestamp(),
    },
    { merge: true },
  )
}

export function scheduleNotesCloudDelete(noteId: string) {
  if (!getCloudUser() || !noteId) return
  pendingCloudDeletes.add(noteId)
  pendingCloudNoteIds.delete(noteId)
  scheduleNotesCloudSave()
}

export async function syncNotesFromCloud(
  existingSnap?: Awaited<ReturnType<typeof getDocs>>,
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const snap = existingSnap ?? (await getDocs(notesCol(db, uid)))
  if (snap.empty) return 0

  const local = await listVideoNotes()
  const localMap = new Map(local.map((n) => [n.id, n]))
  const merged: VideoNoteEntry[] = []
  let changed = 0

  for (const row of snap.docs) {
    const data = row.data() as CloudNoteDoc
    if (data.deleted) continue
    const cloud: CloudNoteDoc = { ...data, id: row.id }
    // Text + stubs only on sync — no Drive image flood on mobile login
    let next = mergeLocalAndCloudNote(localMap.get(row.id), cloud)
    next = await hydrateNoteImages(next, { lazy: true })
    const prev = localMap.get(row.id)
    const prevImgs = collectNoteImages(prev ?? ({} as VideoNoteEntry))
    const nextImgs = collectNoteImages(next)
    const imagesChanged =
      prevImgs.length !== nextImgs.length ||
      nextImgs.some((img) => {
        const p = prevImgs.find((x) => x.id === img.id)
        return (
          !p ||
          Boolean(img.dataUrl) !== Boolean(p.dataUrl) ||
          img.storagePath !== p.storagePath ||
          img.caption !== p.caption
        )
      })
    if (
      !prev ||
      prev.updatedAt !== next.updatedAt ||
      JSON.stringify(prev.sourceRefs ?? []) !==
        JSON.stringify(next.sourceRefs ?? []) ||
      prev.libraryVideoId !== next.libraryVideoId ||
      prev.body !== next.body ||
      imagesChanged
    ) {
      changed += 1
    }
    merged.push(next)
    localMap.delete(row.id)
  }

  for (const leftover of localMap.values()) {
    merged.push(await hydrateNoteImages(leftover, { lazy: true }))
  }

  if (changed > 0 || merged.length !== local.length) {
    await putVideoNotesBulk(merged)
  }
  return changed
}

/**
 * Push notes that are missing on cloud, newer locally, or still have
 * unuploaded screenshot bytes. Skips rewriting every stub on mobile login.
 */
export async function pushNotesNeedingCloud(
  existingSnap?: Awaited<ReturnType<typeof getDocs>>,
): Promise<number> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return 0
  const snap = existingSnap ?? (await getDocs(notesCol(db, uid)))
  const cloudUpdated = new Map<string, string>()
  for (const row of snap.docs) {
    const data = row.data() as CloudNoteDoc
    if (data.deleted) continue
    cloudUpdated.set(row.id, data.updatedAt || '')
  }
  const local = await listVideoNotes()
  let n = 0
  const errors: string[] = []
  for (const note of local) {
    const remoteAt = cloudUpdated.get(note.id)
    const needsImageUpload = collectNoteImages(note).some(
      (img) =>
        Boolean(img.dataUrl?.startsWith('data:')) &&
        !isGdriveOrAppwritePath(img.storagePath),
    )
    if (
      remoteAt != null &&
      remoteAt >= note.updatedAt &&
      !needsImageUpload
    ) {
      continue
    }
    try {
      await pushOneNoteToCloud(note)
      n += 1
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      errors.push(`${note.id}: ${msg}`)
      console.warn('Note cloud push failed', note.id, e)
    }
  }
  if (errors.length && n === 0) {
    throw new Error(errors.slice(0, 2).join(' · '))
  }
  if (errors.length) {
    console.warn('Some notes failed to upload', errors)
  }
  return n
}

/** Awaitable flush of queued note uploads (used before Sync reconcile). */
export async function flushNotesCloudSaveAsync(): Promise<void> {
  if (!getCloudUser()) return
  if (notesSaveTimer) {
    clearTimeout(notesSaveTimer)
    notesSaveTimer = null
  }
  const ids = [...pendingCloudNoteIds]
  const deletes = [...pendingCloudDeletes]
  if (!ids.length && !deletes.length) return
  pendingCloudNoteIds.clear()
  pendingCloudDeletes.clear()
  try {
    for (const id of deletes) await tombstoneNoteInCloud(id)
    if (!ids.length) return
    const all = await listVideoNotes()
    const byId = new Map(all.map((n) => [n.id, n]))
    for (const id of ids) {
      const row = byId.get(id)
      if (!row) continue
      try {
        await pushOneNoteToCloud(row)
      } catch (e) {
        pendingCloudNoteIds.add(id)
        console.warn('Note flush push failed', id, e)
      }
    }
  } catch (e) {
    for (const id of ids) pendingCloudNoteIds.add(id)
    for (const id of deletes) pendingCloudDeletes.add(id)
    console.warn('Notes cloud flush failed', e)
  }
}

/** Full reconcile: pull cloud → merge IDB → push local-newer / pending images. */
export async function reconcileNotesCloud(): Promise<{
  pulled: number
  pushed: number
}> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return { pulled: 0, pushed: 0 }
  // Upload any debounced edits first so the other device can pull them
  await flushNotesCloudSaveAsync()
  // Fresh list after flush — shared by pull + push
  const snap = await getDocs(notesCol(db, uid))
  const pulled = await syncNotesFromCloud(snap)
  const pushed = await pushNotesNeedingCloud(snap)
  return { pulled, pushed }
}

/** Flush queued note uploads when the tab backgrounds (mobile Chrome). */
export function flushNotesCloudSave() {
  void flushNotesCloudSaveAsync()
}

if (typeof window !== 'undefined') {
  const onHide = () => flushNotesCloudSave()
  window.addEventListener('pagehide', onHide)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') onHide()
  })
}

/** @deprecated Prefer reconcileNotesCloud / pushNotesToCloud */
export async function pushNotesMetaToCloud(
  notes: VideoNoteEntry[],
): Promise<number> {
  return pushNotesToCloud(notes)
}
