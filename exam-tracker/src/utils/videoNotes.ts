/** Rich YouTube study notes (text + screenshots), keyed by YouTube video id. */

export type VideoNoteImage = {
  id: string
  /** Compressed JPEG data URL */
  dataUrl: string
  createdAt: string
}

export type VideoNoteEntry = {
  id: string
  /** YouTube 11-char id — primary join key */
  videoId: string
  /** ExamPulse library row when known */
  libraryVideoId?: string
  /** Canonical section for rollups */
  section: string
  body: string
  /** Optional clip time in seconds */
  timestampSec?: number
  images: VideoNoteImage[]
  createdAt: string
  updatedAt: string
}

export function newNoteId(prefix = 'vn'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36)}`
}

export function formatNoteClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const r = s % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
  }
  return `${m}:${String(r).padStart(2, '0')}`
}

/** Resize + JPEG-compress a pasted/uploaded screenshot for IndexedDB. */
export async function compressNoteImage(
  source: Blob | ImageBitmap,
  maxWidth = 1280,
  quality = 0.72,
): Promise<string> {
  const bitmap =
    source instanceof ImageBitmap ? source : await createImageBitmap(source)
  const scale = Math.min(1, maxWidth / Math.max(1, bitmap.width))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Canvas unavailable')
  }
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', quality)
}

export async function compressNoteImageFile(file: File): Promise<string> {
  return compressNoteImage(file)
}

/** Build absolute Capture URL for a YouTube video (hash router safe). */
export function videoCaptureHref(opts: {
  videoId: string
  timestampSec?: number
  section?: string
}): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`
  const params = new URLSearchParams()
  params.set('v', opts.videoId)
  if (opts.timestampSec != null && opts.timestampSec > 0) {
    params.set('t', String(Math.floor(opts.timestampSec)))
  }
  if (opts.section) params.set('section', opts.section)
  // Prefer hash route used on GitHub Pages
  const path = `youtube/capture?${params.toString()}`
  if (import.meta.env.BASE_URL.includes('/Projects/exam-tracker')) {
    return `${base}#/${path}`
  }
  return `${base.replace(/\/$/, '')}/${path}`
}

/** Bookmarklet source that opens Capture for the current YouTube tab. */
export function buildCaptureBookmarklet(): string {
  const base = `${window.location.origin}${import.meta.env.BASE_URL}`
  const useHash = import.meta.env.BASE_URL.includes('/Projects/exam-tracker')
  const prefix = useHash ? '#/youtube/capture?' : 'youtube/capture?'
  const js = [
    '(function(){',
    'var u=location.href;',
    'var m=u.match(/[?&]v=([\\w-]{11})/)||u.match(/youtu\\.be\\/([\\w-]{11})/)||u.match(/\\/(?:embed|shorts|live)\\/([\\w-]{11})/);',
    "if(!m){alert('Open a YouTube watch page first');return;}",
    'var t=(u.match(/[?&](?:t|start)=(\\d+)/)||[])[1]||"";',
    'var q="v="+m[1]+(t?"&t="+t:"");',
    `var dest=${JSON.stringify(base)}+${JSON.stringify(prefix)}+q;`,
    "window.open(dest,'_blank','noopener');",
    '})();',
  ].join('')
  return `javascript:${js}`
}
