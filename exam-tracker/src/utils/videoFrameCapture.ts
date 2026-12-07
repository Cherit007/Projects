/** Grab a still from an HTML5 <video> or (fallback) the shared tab / player region. */

import {
  findYouTubePlayerElement,
  getYouTubePlayerBridge,
} from './youtubePlayerBridge'

export function findCaptureVideo(): HTMLVideoElement | null {
  const videos = Array.from(document.querySelectorAll('video')).filter(
    (v): v is HTMLVideoElement =>
      v instanceof HTMLVideoElement &&
      // Ignore ephemeral tab-capture <video> elements we create ourselves
      !v.dataset.ytTabCapture,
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
   * After freezing, return the player to paused at the same timestamp
   * (default true). A brief play still runs during the freeze so YouTube
   * hides the big play button / controls — then we pause again.
   */
  keepPaused?: boolean
}

/** Live tab-share stream — reused so Allow is only needed once per session. */
let cachedTabStream: MediaStream | null = null
/** In-flight Allow so parallel click handlers share one prompt. */
let pendingTabStream: Promise<MediaStream> | null = null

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
  // Kick off tab-share ASAP while the click gesture is still live.
  // (YouTube path needs it; local <video> ignores the result.)
  const streamPromise = getTabCaptureStream().catch((err) => err as unknown)

  document.documentElement.classList.add('yt-frame-capturing')
  try {
    const video = findCaptureVideo()
    const direct = video ? freezeVideoElement(video) : null
    if (direct) return direct

    const streamOrErr = await streamPromise
    if (streamOrErr instanceof MediaStream) {
      return await captureYouTubePlayerFrame({
        keepPaused,
        stream: streamOrErr,
      })
    }
    const denied =
      streamOrErr instanceof DOMException || streamOrErr instanceof Error
        ? /NotAllowed|Abort|Permission|denied|cancel/i.test(
            `${streamOrErr.name} ${streamOrErr.message}`,
          )
        : false
    if (denied) throw streamOrErr
    // Preferred constraints failed — plain prompt path inside getTabCaptureStream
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
  const preferred: DisplayMediaStreamOptions & Record<string, unknown> = {
    video: true,
    audio: false,
    // Chromium: skip the full picker and prefer this tab
    preferCurrentTab: true,
    selfBrowserSurface: 'include',
    surfaceSwitching: 'exclude',
    monitorTypeSurfaces: 'exclude',
  }
  try {
    return await navigator.mediaDevices.getDisplayMedia(preferred)
  } catch (err) {
    // Older browsers / denied preferred constraints — plain prompt
    const name = err instanceof DOMException ? err.name : ''
    if (name === 'NotAllowedError' || name === 'AbortError') throw err
    return navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: false,
    })
  }
}

/** Return a live tab stream — prompts Allow only when none is cached. */
export async function getTabCaptureStream(): Promise<MediaStream> {
  const live = liveTabTrack()
  if (live && cachedTabStream) return cachedTabStream
  if (pendingTabStream) return pendingTabStream
  pendingTabStream = openTabCaptureStream()
    .then((stream) => rememberTabStream(stream))
    .finally(() => {
      pendingTabStream = null
    })
  return pendingTabStream
}

/**
 * Soft-crop a full-tab freeze to an element's viewport box.
 * Draws from the live capture <video> at the same resolution as `frame`.
 * `insetCss` trims Chrome’s blue share outline when present.
 */
function softCropFrameToElement(
  frame: Frame,
  video: HTMLVideoElement,
  el: HTMLElement,
  insetCss = 4,
): Frame {
  const rect = el.getBoundingClientRect()
  if (rect.width < 8 || rect.height < 8) return frame
  const scaleX = frame.width / Math.max(1, window.innerWidth)
  const scaleY = frame.height / Math.max(1, window.innerHeight)
  const insetX = Math.round(insetCss * scaleX)
  const insetY = Math.round(insetCss * scaleY)
  const sx = Math.max(0, Math.round(rect.left * scaleX) + insetX)
  const sy = Math.max(0, Math.round(rect.top * scaleY) + insetY)
  const sw = Math.min(
    frame.width - sx,
    Math.round(rect.width * scaleX) - insetX * 2,
  )
  const sh = Math.min(
    frame.height - sy,
    Math.round(rect.height * scaleY) - insetY * 2,
  )
  if (sw < 8 || sh < 8) return frame
  const c = document.createElement('canvas')
  c.width = sw
  c.height = sh
  const ctx = c.getContext('2d')
  if (!ctx) return frame
  try {
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh)
  } catch {
    return frame
  }
  return {
    dataUrl: c.toDataURL('image/jpeg', 0.92),
    width: sw,
    height: sh,
  }
}

/** True when the live capture <video> is painting near-black frames. */
function captureLooksBlank(video: HTMLVideoElement): boolean {
  try {
    if (video.videoWidth < 2 || video.videoHeight < 2) return true
    const c = document.createElement('canvas')
    const w = 64
    const h = 36
    c.width = w
    c.height = h
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) return false
    ctx.drawImage(video, 0, 0, w, h)
    const data = ctx.getImageData(0, 0, w, h).data
    let sum = 0
    let samples = 0
    for (let i = 0; i < data.length; i += 16) {
      sum += data[i]! + data[i + 1]! + data[i + 2]!
      samples += 1
    }
    const avg = samples ? sum / (samples * 3) : 0
    return avg < 6
  } catch {
    return false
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
 * Brief play + hover steal so YouTube hides the big play button / controls.
 * Always restores pause (+ seek) afterward when `restorePaused` is set.
 * Keeps `yt-frame-capturing` on for the whole reveal — restore does NOT
 * clear it (caller clears after the freeze).
 */
async function beginCleanPlayerReveal(
  playerEl: HTMLElement,
  primed: PlayerSnapshot,
  restorePaused: boolean,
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
    const deadline = Date.now() + 2200
    while (Date.now() < deadline) {
      if (b.getPlayerState() === PLAYING) break
      b.play()
      await delay(100)
    }
  }

  // Desktop YouTube auto-hides chrome ~1.5–2s after hover leaves
  await delay(1800)

  return {
    timeSec: primed.timeSec,
    restore: () => {
      try {
        if (restorePaused || primed.wasPaused) {
          forcePlayerPaused(primed.timeSec)
        }
      } catch {
        /* ignore */
      }
      removeShield()
      // Do not remove yt-frame-capturing here — freeze may still be in flight
    },
  }
}

function bindCaptureVideo(stream: MediaStream): HTMLVideoElement {
  const video = document.createElement('video')
  video.dataset.ytTabCapture = '1'
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  return video
}

/** Share-this-tab capture — works with YouTube iframes after the user picks the tab. */
export async function captureDisplayFrame(): Promise<Frame> {
  const stream = await getTabCaptureStream()
  const video = bindCaptureVideo(stream)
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

type CaptureYtOptions = CaptureSnipOptions & {
  /** Pre-acquired stream (keeps Allow tied to the click gesture). */
  stream?: MediaStream
}

/**
 * Capture the in-page YouTube player, soft-cropped to the player box.
 * First call may ask to share this tab; later calls reuse that share.
 *
 * Briefly plays so YouTube hides the play button / controls, freezes a
 * clean still, then restores pause when keepPaused (default).
 * Skips Element Capture `cropTo` (that paints Chrome’s blue restrict ring).
 */
export async function captureYouTubePlayerFrame(
  opts: CaptureYtOptions = {},
): Promise<Frame & { timeSec: number }> {
  const keepPaused = opts.keepPaused !== false
  const el = findYouTubePlayerElement()
  if (!el) {
    throw new Error('No YouTube player on this page')
  }

  document.documentElement.classList.add('yt-frame-capturing')

  const primed = snapshotPlayerState()

  let stream = opts.stream ?? (await getTabCaptureStream())
  if (!liveTabTrack()) {
    // Cached track died between calls
    releaseTabCaptureStream()
    stream = await getTabCaptureStream()
  }

  const video = bindCaptureVideo(stream)

  let restore: (() => void) | null = null
  try {
    await video.play()
    await waitForVideoFrame(video)

    // Always clear YT chrome (play button / CC) with a short play+hover steal
    const reveal = await beginCleanPlayerReveal(el, primed, keepPaused)
    restore = reveal.restore

    await waitForPaintedFrames(video, 4)
    await delay(80)

    // Stale/black cached share → wait, then drop cache and re-prompt once
    if (captureLooksBlank(video)) {
      await waitForPaintedFrames(video, 3)
    }
    if (captureLooksBlank(video) && !opts.stream) {
      restore?.()
      restore = null
      releaseTabCaptureStream()
      stream = await getTabCaptureStream()
      video.srcObject = stream
      await video.play()
      await waitForVideoFrame(video)
      const reveal2 = await beginCleanPlayerReveal(el, primed, keepPaused)
      restore = reveal2.restore
      await waitForPaintedFrames(video, 4)
    }
    if (captureLooksBlank(video)) {
      throw new Error('Tab share returned a blank frame — try Allow again')
    }

    const frozen = freezeVideoElement(video)
    if (!frozen) throw new Error('Could not freeze the player frame')

    // Soft-crop with inset — avoids Chrome blue share ring in the still
    const frame = softCropFrameToElement(frozen, video, el, 5)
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
