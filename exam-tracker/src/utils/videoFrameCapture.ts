/** Grab a still from an HTML5 <video> or (fallback) the shared tab stream. */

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

/** Share-this-tab capture — works with YouTube iframes after the user picks the tab. */
export async function captureDisplayFrame(): Promise<{
  dataUrl: string
  width: number
  height: number
}> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Tab capture is not supported in this browser')
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: true,
    audio: false,
  })
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = stream
  try {
    await video.play()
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
    // Two rAFs so the first painted frame is available
    await new Promise<void>((r) =>
      requestAnimationFrame(() => requestAnimationFrame(() => r())),
    )
    const frozen = freezeVideoElement(video)
    if (!frozen) throw new Error('Could not freeze the shared tab')
    return {
      dataUrl: frozen.dataUrl,
      width: frozen.width,
      height: frozen.height,
    }
  } finally {
    stream.getTracks().forEach((t) => t.stop())
    video.srcObject = null
  }
}

export async function frameFromImageSource(
  source: Blob | ImageBitmap,
): Promise<{ dataUrl: string; width: number; height: number }> {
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
