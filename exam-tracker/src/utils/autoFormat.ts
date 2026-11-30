/**
 * Heuristics to turn messy plain notes (Apple Notes paste leftovers)
 * into study markdown: headings, bullets, GFM tables.
 */

/** If plain text looks like columns, return a GFM table; else null. */
export function plainTextToMarkdownTable(raw: string): string | null {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''))
    .filter((l) => l.trim().length > 0)
  if (lines.length < 2) return null

  // Already a markdown table
  if (lines[0].includes('|') && lines.some((l) => /^\s*\|?\s*-+/.test(l))) {
    return lines.join('\n')
  }

  // Pipe-separated without delimiter row
  if (lines.every((l) => l.includes('|')) && lines.length >= 2) {
    const cells = lines.map((l) =>
      l
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim()),
    )
    if (cells.every((r) => r.length >= 2)) return rowsToGfm(cells)
  }

  // Tab-separated
  if (lines.every((l) => l.includes('\t'))) {
    const cells = lines.map((l) => l.split('\t').map((c) => c.trim()))
    if (cells.every((r) => r.length >= 2)) return rowsToGfm(cells)
  }

  // Multi-space columns (2+ spaces)
  const spaceRows = lines.map((l) =>
    l.trim().split(/\s{2,}/).map((c) => c.trim()),
  )
  if (
    spaceRows.length >= 2 &&
    spaceRows.every((r) => r.length >= 2) &&
    columnCountStable(spaceRows)
  ) {
    return rowsToGfm(spaceRows)
  }

  return null
}

function columnCountStable(rows: string[][]): boolean {
  const n = rows[0].length
  if (n < 2) return false
  return rows.every((r) => Math.abs(r.length - n) <= 1)
}

function rowsToGfm(rows: string[][]): string {
  const width = Math.max(...rows.map((r) => r.length))
  if (width < 2) return rows.map((r) => r.join(' ')).join('\n')
  const pad = (r: string[]) => {
    const x = r.map((c) => c.replace(/\|/g, '\\|'))
    while (x.length < width) x.push('')
    return x
  }
  const normalized = rows.map(pad)
  const header = normalized[0]
  const body = normalized.slice(1)
  const sep = header.map(() => '---')
  const line = (r: string[]) => `| ${r.join(' | ')} |`
  return [line(header), line(sep), ...body.map(line)].join('\n')
}

/**
 * Conservative auto-format: headings + bullets. Leaves existing # / - alone.
 * Does not rewrite mid-document aggressively.
 */
export function autoFormatMarkdown(raw: string): string {
  const tableTry = plainTextToMarkdownTable(raw)
  // If the whole blob is a table, return it
  if (tableTry && !raw.includes('\n\n') && raw.split('\n').length <= 20) {
    const nonEmpty = raw.split('\n').filter((l) => l.trim()).length
    if (nonEmpty >= 2 && tableTry.includes('| ---')) return tableTry
  }

  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    // Pass through existing markdown table blocks
    if (trimmed.startsWith('|') && trimmed.includes('|')) {
      const block: string[] = []
      while (i < lines.length && lines[i].trim().includes('|')) {
        block.push(lines[i])
        i++
      }
      const asTable = plainTextToMarkdownTable(block.join('\n'))
      out.push(asTable ?? block.join('\n'))
      continue
    }

    if (!trimmed) {
      out.push('')
      i++
      continue
    }

    // Already markdown heading / list
    if (/^#{1,3}\s/.test(trimmed) || /^[-*•]\s+/.test(trimmed) || /^\d+[.)]\s+/.test(trimmed)) {
      if (/^[*•]\s+/.test(trimmed)) {
        out.push(trimmed.replace(/^[*•]\s+/, '- '))
      } else if (/^\d+[.)]\s+/.test(trimmed)) {
        out.push(trimmed.replace(/^(\d+)[.)]\s+/, '$1. '))
      } else {
        out.push(trimmed)
      }
      i++
      continue
    }

    // Bullet-like: · or – or — prefix
    if (/^[·–—]\s+/.test(trimmed)) {
      out.push(`- ${trimmed.replace(/^[·–—]\s+/, '')}`)
      i++
      continue
    }

    // Numbered without markdown: "1) foo" already handled; "1 foo" skip

    // Heading heuristic: short line, no terminal punctuation, next blank or longer body
    const next = lines[i + 1]?.trim() ?? ''
    const nextNext = lines[i + 2]?.trim() ?? ''
    const looksHeading =
      trimmed.length <= 72 &&
      trimmed.length >= 2 &&
      !/[.!?]$/.test(trimmed) &&
      !trimmed.includes('|') &&
      !/^https?:\/\//i.test(trimmed) &&
      (isTitleCaseOrCaps(trimmed) ||
        (next === '' && nextNext.length > trimmed.length) ||
        (next !== '' && next.length > trimmed.length * 1.4 && !isTitleCaseOrCaps(next)))

    if (looksHeading && !trimmed.startsWith('**')) {
      out.push(`# ${trimmed.replace(/^#+\s*/, '')}`)
      i++
      continue
    }

    // "Term - definition" / "Term: definition" on one line → bullet
    const def = trimmed.match(/^(.{2,40}?)\s*[-–—:]\s+(.+)$/)
    if (def && !def[1].includes('.') && def[2].length > 3) {
      out.push(`- ${def[1].trim()} — ${def[2].trim()}`)
      i++
      continue
    }

    out.push(line)
    i++
  }

  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    // Clear paste leftovers: empty ** ** and wrapped **word** (pad shows raw markdown)
    .replace(/\*\*\s*\*\*/g, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim()
}

function isTitleCaseOrCaps(s: string): boolean {
  if (s === s.toUpperCase() && /[A-Z]/.test(s) && s.length <= 48) return true
  const words = s.split(/\s+/).filter(Boolean)
  if (words.length < 1 || words.length > 10) return false
  const titled = words.filter((w) => /^[A-Z0-9]/.test(w)).length
  return titled / words.length >= 0.7
}

export type NoteFontPreset = 'clean' | 'classic' | 'hand' | 'mixed'

export const NOTE_FONT_PRESETS: Array<{
  id: NoteFontPreset
  label: string
  hint: string
}> = [
  { id: 'clean', label: 'Clean', hint: 'Nunito — clear for revision' },
  { id: 'classic', label: 'Classic', hint: 'Literata — long reading' },
  { id: 'hand', label: 'Hand', hint: 'Caveat — cursive notes' },
  { id: 'mixed', label: 'Mixed', hint: 'Clean titles + cursive body' },
]
