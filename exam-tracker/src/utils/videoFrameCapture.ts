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

export type CaptureFrame = { dataUrl: string; width: number; height: number }

type Frame = CaptureFrame

/**
 * Freeze a local <video> or (YouTube) grab this tab — call from a click
 * handler so the crop UI can open straight on the frame.
 * Hides app chrome (Q&A modal, notes pad, snip UI) for a clean still.
 */
export async function captureFrameForSnip(): Promise<CaptureFrame> {
  document.documentElement.classList.add('yt-frame-capturing')
  try {
    const video = findCaptureVideo()
    const direct = video ? freezeVideoElement(video) : null
    if (direct) return direct
    return await captureYouTubePlayerFrame()
  } finally {
    document.documentElement.classList.remove('yt-frame-capturing')
    document
      .querySelectorAll('.yt-capture-hover-shield')
      .forEach((n) => n.remove())
  }
}

type CropTargetCtor = {
  fromElement: (el: Element) => Promise<unknown>
}

type CroppableTrack = MediaStreamTrack & {
  cropTo?: (target: unknown) => Promise<void>
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

function ytPlayerState(): {
  PLAYING: number
  PAUSED: number
} {
  const YT = (
    window as unknown as {
      YT?: { PlayerState?: { PAUSED?: number; PLAYING?: number } }
    }
  ).YT
  return {
    PLAYING: YT?.PlayerState?.PLAYING ?? 1,
    PAUSED: YT?.PlayerState?.PAUSED ?? 2,
  }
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

/** Prefer a fresh painted frame from the capture stream when the browser supports it. */
async function waitForPaintedFrames(
  video: HTMLVideoElement,
  count: number,
): Promise<void> {
  const anyVideo = video as HTMLVideoElement & {
    requestVideoFrameCallback?: (
      cb: (now: number, meta: unknown) => void,
    ) => number
  }
  if (typeof anyVideo.requestVideoFrameCallback !== 'function') {
    await delay(120 * count)
    return
  }
  for (let i = 0; i < count; i++) {
    await new Promise<void>((resolve) => {
      const t = window.setTimeout(() => resolve(), 800)
      anyVideo.requestVideoFrameCallback!(() => {
        window.clearTimeout(t)
        resolve()
      })
    })
  }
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

/**
 * Invisible hit-target over the player so YouTube thinks the mouse left.
 * Opacity 0 → not visible in the tab capture; pointer-events still steal hover.
 */
function mountHoverShield(playerEl: HTMLElement): () => void {
  const shield = document.createElement('div')
  shield.className = 'yt-capture-hover-shield'
  shield.setAttribute('aria-hidden', 'true')
  const wrap = playerEl.classList.contains('yt-player-wrap')
    ? playerEl
    : playerEl.closest('.yt-player-wrap') || playerEl
  const host = wrap instanceof HTMLElement ? wrap : playerEl
  const prevPos = host.style.position
  if (getComputedStyle(host).position === 'static') {
    host.style.position = 'relative'
  }
  host.appendChild(shield)
  return () => {
    shield.remove()
    host.style.position = prevPos
  }
}

type CleanReveal = {
  timeSec: number
  restore: () => void
}

/**
 * Keep playback going + steal hover so YouTube hides pause/play chrome.
 * Call `restore()` after the freeze to return to the paused timestamp.
 */
async function beginCleanPlayerReveal(
  playerEl: HTMLElement,
  primed: { timeSec: number; wasPaused: boolean },
): Promise<CleanReveal> {
  const b = getYouTubePlayerBridge()
  const { PLAYING } = ytPlayerState()

  document.documentElement.classList.add('yt-frame-capturing')
  const removeShield = mountHoverShield(playerEl)

  // Blur anything focused so the iframe doesn't keep "active" chrome
  try {
    ;(document.activeElement as HTMLElement | null)?.blur?.()
  } catch {
    /* ignore */
  }

  if (b) b.play()

  // Wait until the API reports PLAYING (playVideo after share-dialog is async)
  if (b) {
    const deadline = Date.now() + 2500
    while (Date.now() < deadline) {
      if (b.getPlayerState() === PLAYING) break
      b.play()
      await delay(120)
    }
  }

  // Desktop YouTube keeps controls while hovered; shield steals hover, then
  // chrome auto-hides after ~1.5–2.5s. Display capture also lags a few frames.
  await delay(2600)

  return {
    timeSec: primed.timeSec,
    restore: () => {
      try {
        if (b && primed.wasPaused) {
          b.pause()
          if (Number.isFinite(primed.timeSec) && primed.timeSec >= 0) {
            b.seekTo(primed.timeSec)
          }
        }
      } catch {
        /* ignore */
      }
      removeShield()
      document.documentElement.classList.remove('yt-frame-capturing')
    },
  }
}

/** Kick playback immediately (while the click gesture is fresh) before share UI. */
function primePlayerPlayback(): { timeSec: number; wasPaused: boolean } {
  const b = getYouTubePlayerBridge()
  const timeSec = b?.getCurrentTime() ?? 0
  const { PLAYING, PAUSED } = ytPlayerState()
  const state = b?.getPlayerState() ?? null
  const wasPaused = state == null ? true : state === PAUSED || state !== PLAYING
  if (b) {
    try {
      b.play()
    } catch {
      /* ignore */
    }
  }
  return { timeSec, wasPaused }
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
 * One-shot: capture the in-page YouTube player without pause/control chrome,
 * cropped to the player box. Needs a one-time "share this tab" click in Chromium.
 */
export async function captureYouTubePlayerFrame(): Promise<
  Frame & { timeSec: number }
> {
  const el = findYouTubePlayerElement()
  if (!el) {
    throw new Error('No YouTube player on this page')
  }

  // Hide app overlays before the share picker so the still has no buttons
  document.documentElement.classList.add('yt-frame-capturing')

  // Start playing before the share dialog so chrome can begin fading
  const primed = primePlayerPlayback()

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

    const reveal = await beginCleanPlayerReveal(el, primed)
    restore = reveal.restore

    await waitForPaintedFrames(video, 4)
    await delay(120)

    const frozen = freezeVideoElement(video)
    if (!frozen) throw new Error('Could not freeze the player frame')

    const frame = cropped ? frozen : softCropFrameToElement(frozen, video, el)
    return { ...frame, timeSec: primed.timeSec }
  } finally {
    restore?.()
    stream.getTracks().forEach((t) => t.stop())
    video.srcObject = null
    document.documentElement.classList.remove('yt-frame-capturing')
    document
      .querySelectorAll('.yt-capture-hover-shield')
      .forEach((n) => n.remove())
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
