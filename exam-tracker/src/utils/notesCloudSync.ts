/**
 * Firebase notes sync — text + screenshots.
 * Image bytes live in Storage; Firestore holds markdown blocks + image stubs
 * (caption/ink/storagePath) so notes round-trip across devices.
 */

import {
  collection,
  doc,
  getDocs,
  setDoc,
  serverTimestamp,
  type Firestore,
} from 'firebase/firestore'
import { getBlob, ref, uploadBytes } from 'firebase/storage'
import { getFirebaseDb, getFirebaseStorage } from '../lib/firebase'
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

async function dataUrlToBlob(dataUrl: string): Promise<Blob | null> {
  if (!dataUrl?.startsWith('data:')) return null
  try {
    const res = await fetch(dataUrl)
    return await res.blob()
  } catch {
    return null
  }
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(blob)
  })
}

function noteImagePath(uid: string, noteId: string, imageId: string): string {
  return `users/${uid}/notes/${noteId}/${imageId}.jpg`
}

async function uploadNoteImage(
  uid: string,
  noteId: string,
  img: VideoNoteImage,
): Promise<string | undefined> {
  if (!img.dataUrl?.startsWith('data:')) return img.storagePath
  const storage = getFirebaseStorage()
  if (!storage) return img.storagePath
  const blob = await dataUrlToBlob(img.dataUrl)
  if (!blob) return img.storagePath
  const path = noteImagePath(uid, noteId, img.id)
  await uploadBytes(ref(storage, path), blob, {
    contentType: blob.type || 'image/jpeg',
  })
  return path
}

async function downloadNoteImage(path: string | undefined): Promise<string> {
  if (!path) return ''
  const storage = getFirebaseStorage()
  if (!storage) return ''
  try {
    const blob = await getBlob(ref(storage, path))
    return await blobToDataUrl(blob)
  } catch {
    return ''
  }
}

function stripImagePayload(
  img: VideoNoteImage,
  storagePath?: string,
): VideoNoteImage {
  return {
    id: img.id,
    dataUrl: '',
    createdAt: img.createdAt,
    caption: img.caption,
    ink: img.ink,
    storagePath: storagePath || img.storagePath,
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
      // Prefer the copy that still has pixels
      if (!prev || (!prev.dataUrl && b.image.dataUrl)) {
        map.set(b.image.id, b.image)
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
    if (b.type !== 'image') return b
    const filled = byId.get(b.image.id)
    return filled ? { ...b, image: filled } : b
  })
  return normalizeVideoNote({ ...note, images, blocks })
}

async function cloudSafeNote(
  uid: string,
  note: VideoNoteEntry,
): Promise<CloudNoteDoc> {
  const n = normalizeVideoNote(note)
  const uploaded = new Map<string, VideoNoteImage>()
  for (const img of collectNoteImages(n)) {
    const storagePath = await uploadNoteImage(uid, n.id, img)
    uploaded.set(
      img.id,
      stripImagePayload(
        { ...img, storagePath: storagePath || img.storagePath },
        storagePath,
      ),
    )
  }

  const blocks = n.blocks?.map((b) => {
    if (b.type !== 'image') return b
    const stub = uploaded.get(b.image.id)
    return stub ? { ...b, image: stub } : { ...b, image: stripImagePayload(b.image) }
  })

  return {
    id: n.id,
    videoId: n.videoId,
    libraryVideoId: n.libraryVideoId,
    section: n.section,
    body: n.body,
    timestampSec: n.timestampSec,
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
  }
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

/** Download any stubbed screenshots from Storage into dataUrls. */
async function hydrateNoteImages(
  note: VideoNoteEntry,
): Promise<VideoNoteEntry> {
  const imgs = collectNoteImages(note)
  if (!imgs.some((i) => !i.dataUrl && i.storagePath)) return note

  const byId = new Map<string, VideoNoteImage>()
  for (const img of imgs) {
    if (img.dataUrl?.startsWith('data:')) {
      byId.set(img.id, img)
      continue
    }
    if (!img.storagePath) {
      byId.set(img.id, img)
      continue
    }
    const dataUrl = await downloadNoteImage(img.storagePath)
    byId.set(img.id, dataUrl ? { ...img, dataUrl } : img)
  }
  return applyImageMap(note, byId)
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
    const payload = await cloudSafeNote(uid, note)
    await setDoc(
      doc(notesCol(db, uid), note.id),
      {
        ...payload,
        cloudUpdatedAt: serverTimestamp(),
      },
      { merge: true },
    )
    n += 1
  }
  return n
}

export async function pushOneNoteToCloud(note: VideoNoteEntry): Promise<void> {
  const uid = getCloudUser()
  const db = getFirebaseDb()
  if (!uid || !db) return
  const payload = await cloudSafeNote(uid, note)
  await setDoc(
    doc(notesCol(db, uid), note.id),
    { ...payload, cloudUpdatedAt: serverTimestamp() },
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
    let next = mergeLocalAndCloudNote(localMap.get(row.id), cloud)
    next = await hydrateNoteImages(next)
    const prev = localMap.get(row.id)
    const prevImgs = collectNoteImages(prev ?? ({} as VideoNoteEntry))
    const nextImgs = collectNoteImages(next)
    const imagesChanged =
      prevImgs.length !== nextImgs.length ||
      nextImgs.some((img, i) => {
        const p = prevImgs.find((x) => x.id === img.id) ?? prevImgs[i]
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

  // Keep purely local notes that never hit cloud — still try to hydrate
  for (const leftover of localMap.values()) {
    merged.push(await hydrateNoteImages(leftover))
  }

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
