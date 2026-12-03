/** Grab a still from an HTML5 <video> or (fallback) the shared tab / player region. */

import {
  findYouTubePlayerElement,
  getYouTubePlayerBridge,
} from './youtubePlayerBridge'

export function findCaptureVideo(): HTMLVideoElement | null {
  const videos = Array.from(document.querySelectorAll('video')).filter(
    (v): v is HTMLVideoElement => v instanceof HTMLVideoElement,
  )
  const ready = videos.find((v) => v.readyState >= 2 && v.videoWidth > 0)
  if (ready) return ready
  return videos.find((v) => v.videoWidth > 0) ?? null
}

export function freezeVideoElement(
  video: HTMLVideoElement,
): { dataUrl: string; width: number; height: number } | null {
  try {
    const c = document.createElement('canvas')
    c.width = video.videoWidth || 640
    c.height = video.videoHeight || 360
    const ctx = c.getContext('2d')
    if (!ctx) return null
    ctx.drawImage(video, 0, 0, c.width, c.height)
    return {
      dataUrl: c.toDataURL('image/jpeg', 0.92),
      width: c.width,
      height: c.height,
    }
  } catch {
    return null
  }
}

type Frame = { dataUrl: string; width: number; height: number }

type CropTargetCtor = {
  fromElement: (el: Element) => Promise<unknown>
}

type CroppableTrack = MediaStreamTrack & {
  cropTo?: (target: unknown) => Promise<void>
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

async function waitForVideoFrame(video: HTMLVideoElement): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const t = window.setTimeout(
      () => reject(new Error('Timed out waiting for tab frame')),
      8000,
    )
    const done = () => {
      window.clearTimeout(t)
      resolve()
    }
    if (video.readyState >= 2 && video.videoWidth > 0) {
      done()
      return
    }
    video.onloadeddata = () => done()
    video.onerror = () => {
      window.clearTimeout(t)
      reject(new Error('Could not read shared tab'))
    }
  })
  await new Promise<void>((r) =>
    requestAnimationFrame(() => requestAnimationFrame(() => r())),
  )
}

async function openTabCaptureStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Tab capture is not supported in this browser')
  }
  const opts: DisplayMediaStreamOptions & Record<string, unknown> = {
    video: true,
    audio: false,
    // Chromium: skip the full picker and prefer this tab
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    monitorTypeSurfaces: 'exclude',
  }
  return navigator.mediaDevices.getDisplayMedia(opts)
}

async function cropTrackToElement(
  track: CroppableTrack,
  el: HTMLElement,
): Promise<boolean> {
  const CropTarget = (
    window as unknown as { CropTarget?: CropTargetCtor }
  ).CropTarget
  if (!CropTarget?.fromElement || typeof track.cropTo !== 'function') {
    return false
  }
  try {
    const target = await CropTarget.fromElement(el)
    await track.cropTo(target)
    return true
  } catch {
    return false
  }
}

/** Soft-crop a full-tab freeze to an element's viewport box (fallback). */
function softCropFrameToElement(
  frame: Frame,
  video: HTMLVideoElement,
  el: HTMLElement,
): Frame {
  const rect = el.getBoundingClientRect()
  if (rect.width < 8 || rect.height < 8) return frame
  const scaleX = frame.width / Math.max(1, window.innerWidth)
  const scaleY = frame.height / Math.max(1, window.innerHeight)
  const sx = Math.max(0, Math.round(rect.left * scaleX))
  const sy = Math.max(0, Math.round(rect.top * scaleY))
  const sw = Math.min(frame.width - sx, Math.round(rect.width * scaleX))
  const sh = Math.min(frame.height - sy, Math.round(rect.height * scaleY))
  if (sw < 8 || sh < 8) return frame
  const c = document.createElement('canvas')
  c.width = sw
  c.height = sh
  const ctx = c.getContext('2d')
  if (!ctx) return frame
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh)
  return {
    dataUrl: c.toDataURL('image/jpeg', 0.92),
    width: sw,
    height: sh,
  }
}

type CleanReveal = {
  timeSec: number
  restore: () => void
}

/**
 * Briefly play so YouTube hides pause/play chrome. Caller must capture, then
 * call `restore()` to put the player back where the student paused.
 */
async function beginCleanPlayerReveal(): Promise<CleanReveal> {
  const b = getYouTubePlayerBridge()
  const timeSec = b?.getCurrentTime() ?? 0
  if (!b) {
    return { timeSec, restore: () => undefined }
  }

  const YT = (
    window as unknown as {
      YT?: { PlayerState?: { PAUSED?: number; PLAYING?: number } }
    }
  ).YT
  const pausedCode = YT?.PlayerState?.PAUSED
  const state = b.getPlayerState()
  const wasPaused =
    pausedCode != null ? state === pausedCode : state !== 1 /* PLAYING */

  document.documentElement.classList.add('yt-frame-capturing')

  if (wasPaused) {
    b.play()
    // YouTube fades overlays shortly after playback resumes
    await delay(480)
  } else {
    await delay(80)
  }

  return {
    timeSec,
    restore: () => {
      try {
        if (wasPaused) {
          b.pause()
          if (Number.isFinite(timeSec) && timeSec >= 0) b.seekTo(timeSec)
        }
      } catch {
        /* ignore */
      }
      document.documentElement.classList.remove('yt-frame-capturing')
    },
  }
}

/** Share-this-tab capture — works with YouTube iframes after the user picks the tab. */
export async function captureDisplayFrame(): Promise<Frame> {
  const stream = await openTabCaptureStream()
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  try {
    await video.play()
    await waitForVideoFrame(video)
    const frozen = freezeVideoElement(video)
    if (!frozen) throw new Error('Could not freeze the shared tab')
    return frozen
  } finally {
    stream.getTracks().forEach((t) => t.stop())
    video.srcObject = null
  }
}

/**
 * One-shot: capture the in-page YouTube player (clean frame, no app chrome),
 * cropped to the player box. Needs a one-time "share this tab" click in Chromium.
 */
export async function captureYouTubePlayerFrame(): Promise<
  Frame & { timeSec: number }
> {
  const el = findYouTubePlayerElement()
  if (!el) {
    throw new Error('No YouTube player on this page')
  }

  const stream = await openTabCaptureStream()
  const track = stream.getVideoTracks()[0] as CroppableTrack | undefined
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream

  let restore: (() => void) | null = null
  try {
    const cropped = track ? await cropTrackToElement(track, el) : false
    await video.play()
    await waitForVideoFrame(video)

    const reveal = await beginCleanPlayerReveal()
    restore = reveal.restore
    // Let the clean (chrome-free) frame paint into the capture stream
    await delay(80)
    await new Promise<void>((r) =>
      requestAnimationFrame(() => requestAnimationFrame(() => r())),
    )

    const frozen = freezeVideoElement(video)
    if (!frozen) throw new Error('Could not freeze the player frame')

    const frame = cropped ? frozen : softCropFrameToElement(frozen, video, el)
    return { ...frame, timeSec: reveal.timeSec }
  } finally {
    restore?.()
    stream.getTracks().forEach((t) => t.stop())
    video.srcObject = null
    document.documentElement.classList.remove('yt-frame-capturing')
  }
}

export async function frameFromImageSource(
  source: Blob | ImageBitmap,
): Promise<Frame> {
  const bitmap =
    source instanceof ImageBitmap ? source : await createImageBitmap(source)
  const c = document.createElement('canvas')
  c.width = bitmap.width
  c.height = bitmap.height
  const ctx = c.getContext('2d')
  if (!ctx) {
    bitmap.close()
    throw new Error('Canvas unavailable')
  }
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  return {
    dataUrl: c.toDataURL('image/jpeg', 0.92),
    width: c.width,
    height: c.height,
  }
}
