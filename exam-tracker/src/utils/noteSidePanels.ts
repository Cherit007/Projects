/** Derive Key Points + Summary cards from note markdown (read-only UI). */

import { noteBlocks, type VideoNoteEntry } from './videoNotes'

export function extractKeyPoints(note: VideoNoteEntry): string[] {
  const out: string[] = []
  for (const b of noteBlocks(note)) {
    if (b.type !== 'text') continue
    const text = b.text

    for (const m of text.matchAll(/==([^=\n]{2,160})==/g)) {
      out.push(m[1]!.trim())
    }

    for (const m of text.matchAll(
      />\s*\[!(important|remember|tip|formula)\][^\n]*\n((?:>.*\n?)*)/gi,
    )) {
      const body = m[2]!
        .split('\n')
        .map((l) => l.replace(/^>\s?/, '').trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, 160)
      if (body) out.push(body)
    }

    for (const line of text.split('\n')) {
      const t = line.trim()
      if (/^[-*]\s+\S/.test(t) && t.length < 120) {
        out.push(t.replace(/^[-*]\s+/, ''))
      }
    }
  }

  const seen = new Set<string>()
  return out
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter((s) => {
      const k = s.toLowerCase()
      if (s.length < 3 || seen.has(k)) return false
      seen.add(k)
      return true
    })
    .slice(0, 8)
}

export function extractSummaryBlurb(note: VideoNoteEntry): string {
  for (const b of noteBlocks(note)) {
    if (b.type !== 'text') continue
    const m = b.text.match(
      />\s*\[!summary\][^\n]*\n((?:>.*\n?)*)/i,
    )
    if (m) {
      return m[1]!
        .split('\n')
        .map((l) => l.replace(/^>\s?/, '').trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, 320)
    }
  }
  // Fall back to first meaningful paragraph after title
  for (const b of noteBlocks(note)) {
    if (b.type !== 'text') continue
    const paras = b.text
      .split(/\n\n+/)
      .map((p) => p.replace(/^#.+$/m, '').trim())
      .filter((p) => p.length > 40 && !p.startsWith('>'))
    if (paras[0]) return paras[0].replace(/\s+/g, ' ').slice(0, 280)
  }
  return ''
}
