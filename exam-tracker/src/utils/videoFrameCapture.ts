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

export type CaptureSnipOptions = {
  /**
   * Keep the YouTube player paused (default true).
   * Avoids the “video resumes while freezing” glitch when opening From video
   * from a paused Q&A form.
   */
  keepPaused?: boolean
}

/** Live tab-share stream — reused so Allow is only needed once per session. */
let cachedTabStream: MediaStream | null = null

function liveTabTrack(): MediaStreamTrack | null {
  const track = cachedTabStream?.getVideoTracks()[0]
  if (!track || track.readyState !== 'live') return null
  return track
}

function rememberTabStream(stream: MediaStream): MediaStream {
  cachedTabStream = stream
  const track = stream.getVideoTracks()[0]
  track?.addEventListener(
    'ended',
    () => {
      if (cachedTabStream === stream) cachedTabStream = null
    },
    { once: true },
  )
  return stream
}

/** Drop the cached share (e.g. user stopped sharing from the browser chip). */
export function releaseTabCaptureStream(): void {
  cachedTabStream?.getTracks().forEach((t) => {
    try {
      t.stop()
    } catch {
      /* ignore */
    }
  })
  cachedTabStream = null
}

export function hasLiveTabCapture(): boolean {
  return Boolean(liveTabTrack())
}

/**
 * Freeze a local <video> or (YouTube) grab this tab — call from a click
 * handler so the crop UI can open straight on the frame.
 * Hides app chrome (Q&A modal, notes pad, snip UI) for a clean still.
 * Keeps the player paused by default; reuses tab share after the first Allow.
 */
export async function captureFrameForSnip(
  opts: CaptureSnipOptions = {},
): Promise<CaptureFrame> {
  const keepPaused = opts.keepPaused !== false
  document.documentElement.classList.add('yt-frame-capturing')
  try {
    const video = findCaptureVideo()
    const direct = video ? freezeVideoElement(video) : null
    if (direct) return direct
    return await captureYouTubePlayerFrame({ keepPaused })
  } finally {
    document.documentElement.classList.remove('yt-frame-capturing')
    document
      .querySelectorAll('.yt-capture-hover-shield')
      .forEach((n) => n.remove())
    // Hard-guarantee pause after Q&A / snip freeze
    if (keepPaused) forcePlayerPaused()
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

function forcePlayerPaused(atSec?: number): void {
  const b = getYouTubePlayerBridge()
  if (!b) return
  try {
    b.pause()
    if (atSec != null && Number.isFinite(atSec) && atSec >= 0) {
      b.seekTo(atSec)
    }
  } catch {
    /* ignore */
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

/** Return a live tab stream — prompts Allow only when none is cached. */
async function getTabCaptureStream(): Promise<MediaStream> {
  const live = liveTabTrack()
  if (live && cachedTabStream) return cachedTabStream
  const stream = await openTabCaptureStream()
  return rememberTabStream(stream)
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

type PlayerSnapshot = { timeSec: number; wasPaused: boolean }

/** Read player clock/pause without kicking playback. */
function snapshotPlayerState(): PlayerSnapshot {
  const b = getYouTubePlayerBridge()
  const timeSec = b?.getCurrentTime() ?? 0
  const { PLAYING, PAUSED } = ytPlayerState()
  const state = b?.getPlayerState() ?? null
  const wasPaused = state == null ? true : state === PAUSED || state !== PLAYING
  return { timeSec, wasPaused }
}

/**
 * Capture while staying paused — no play()/resume.
 */
async function beginPausedPlayerReveal(
  playerEl: HTMLElement,
  primed: PlayerSnapshot,
): Promise<CleanReveal> {
  document.documentElement.classList.add('yt-frame-capturing')
  const removeShield = mountHoverShield(playerEl)
  try {
    ;(document.activeElement as HTMLElement | null)?.blur?.()
  } catch {
    /* ignore */
  }
  forcePlayerPaused(primed.timeSec)
  await delay(180)
  return {
    timeSec: primed.timeSec,
    restore: () => {
      forcePlayerPaused(primed.timeSec)
      removeShield()
      document.documentElement.classList.remove('yt-frame-capturing')
    },
  }
}

/**
 * Keep playback going + steal hover so YouTube hides pause/play chrome.
 * Only used when keepPaused is false.
 */
async function beginCleanPlayerReveal(
  playerEl: HTMLElement,
  primed: PlayerSnapshot,
): Promise<CleanReveal> {
  const b = getYouTubePlayerBridge()
  const { PLAYING } = ytPlayerState()

  document.documentElement.classList.add('yt-frame-capturing')
  const removeShield = mountHoverShield(playerEl)

  try {
    ;(document.activeElement as HTMLElement | null)?.blur?.()
  } catch {
    /* ignore */
  }

  if (b) b.play()

  if (b) {
    const deadline = Date.now() + 2500
    while (Date.now() < deadline) {
      if (b.getPlayerState() === PLAYING) break
      b.play()
      await delay(120)
    }
  }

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

/** Share-this-tab capture — works with YouTube iframes after the user picks the tab. */
export async function captureDisplayFrame(): Promise<Frame> {
  const stream = await getTabCaptureStream()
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
    // Keep the shared stream alive for the next snip (no re-Allow)
    video.srcObject = null
  }
}

/**
 * Capture the in-page YouTube player, cropped to the player box.
 * First call may ask to share this tab; later calls reuse that share.
 * Defaults to keeping the player paused (no auto-resume).
 */
export async function captureYouTubePlayerFrame(
  opts: CaptureSnipOptions = {},
): Promise<Frame & { timeSec: number }> {
  const keepPaused = opts.keepPaused !== false
  const el = findYouTubePlayerElement()
  if (!el) {
    throw new Error('No YouTube player on this page')
  }

  document.documentElement.classList.add('yt-frame-capturing')

  const primed = snapshotPlayerState()
  if (keepPaused) {
    forcePlayerPaused(primed.timeSec)
  }

  const stream = await getTabCaptureStream()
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

    const reveal = keepPaused
      ? await beginPausedPlayerReveal(el, primed)
      : await beginCleanPlayerReveal(el, primed)
    restore = reveal.restore

    await waitForPaintedFrames(video, keepPaused ? 2 : 4)
    await delay(keepPaused ? 60 : 120)

    // Re-assert pause right before the freeze (stream grab must not leave YT playing)
    if (keepPaused) forcePlayerPaused(primed.timeSec)

    const frozen = freezeVideoElement(video)
    if (!frozen) throw new Error('Could not freeze the player frame')

    const frame = cropped ? frozen : softCropFrameToElement(frozen, video, el)
    return { ...frame, timeSec: primed.timeSec }
  } finally {
    restore?.()
    // Do NOT stop tracks — reuse for the next From video / snip
    video.srcObject = null
    document.documentElement.classList.remove('yt-frame-capturing')
    document
      .querySelectorAll('.yt-capture-hover-shield')
      .forEach((n) => n.remove())
    if (keepPaused) forcePlayerPaused(primed.timeSec)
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
