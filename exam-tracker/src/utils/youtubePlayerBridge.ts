/** Live handle to the in-page YouTube IFrame API player (for frame capture). */

export type YouTubePlayerBridge = {
  getHostEl: () => HTMLElement | null
  getCurrentTime: () => number
  /** YT.PlayerState value, or null if unavailable */
  getPlayerState: () => number | null
  play: () => void
  pause: () => void
  seekTo: (seconds: number) => void
}

let bridge: YouTubePlayerBridge | null = null

export function registerYouTubePlayerBridge(
  next: YouTubePlayerBridge | null,
): void {
  bridge = next
}

export function getYouTubePlayerBridge(): YouTubePlayerBridge | null {
  return bridge
}

export function findYouTubePlayerElement(): HTMLElement | null {
  return (
    bridge?.getHostEl() ??
    (document.querySelector('.yt-player-wrap') as HTMLElement | null) ??
    (document.querySelector('.yt-player-host') as HTMLElement | null)
  )
}
