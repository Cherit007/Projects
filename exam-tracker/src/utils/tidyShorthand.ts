/**
 * Turn messy lecture shorthand into clean markdown while keeping the user's
 * exact words (no synonym swaps / paraphrasing).
 *
 * Examples:
 *   friable = weak, flimsy // opp: ductile
 *   spurious → false / fake // ant: genuine
 *   Root: Frag = to break
 */

export type TidyShorthandResult = {
  markdown: string
  /** Primary term when a definition line was found */
  primaryTerm?: string
  /** Suggested mnemonic cue from the primary term */
  mnemonicHint?: string
}

type ParsedLine =
  | {
      kind: 'def'
      term: string
      meaning: string
      opposite?: string
    }
  | { kind: 'root'; label: string; gloss: string }
  | { kind: 'raw'; text: string }

const ARROW = /(?:→|->|=>|—|–)/
const OPP = /(?:\/\/|\/)\s*(?:opp(?:osite)?|ant(?:onym)?)\s*[:=]\s*(.+)$/i
const ROOT = /^(?:root|etym)\s*[:=]\s*(.+)$/i

function splitOpp(rest: string): { meaning: string; opposite?: string } {
  const m = rest.match(OPP)
  if (!m) return { meaning: rest.trim() }
  return {
    meaning: rest.slice(0, m.index).trim().replace(/[,;]\s*$/, ''),
    opposite: m[1]!.trim(),
  }
}

function parseLine(raw: string): ParsedLine | null {
  const text = raw.trim()
  if (!text) return null

  const root = text.match(ROOT)
  if (root) {
    const body = root[1]!.trim()
    const eq = body.match(/^(.+?)\s*(?:=|→|->)\s*(.+)$/)
    if (eq) {
      return { kind: 'root', label: eq[1]!.trim(), gloss: eq[2]!.trim() }
    }
    return { kind: 'root', label: body, gloss: '' }
  }

  // term = meaning // opp: x   OR   term → meaning
  const eq = text.match(
    new RegExp(`^(.+?)\\s*(?:=|${ARROW.source})\\s*(.+)$`),
  )
  if (eq) {
    const term = eq[1]!.trim()
    const { meaning, opposite } = splitOpp(eq[2]!)
    if (term && meaning) {
      return { kind: 'def', term, meaning, opposite }
    }
  }

  // term: meaning
  const colon = text.match(/^([^:]{1,48}):\s+(.+)$/)
  if (colon && !/^\d+$/.test(colon[1]!.trim())) {
    const term = colon[1]!.trim()
    const { meaning, opposite } = splitOpp(colon[2]!)
    return { kind: 'def', term, meaning, opposite }
  }

  return { kind: 'raw', text }
}

function titleCaseKeep(term: string): string {
  // Keep ALL-CAPS / mixed case the user typed; only capitalize plain lowercase words.
  if (/[A-Z]/.test(term) || /[^a-zA-Z0-9\s'-]/.test(term)) return term
  return term.replace(/\b([a-z])/g, (c) => c.toUpperCase())
}

function mnemonicFromTerm(term: string): string {
  const t = term.trim()
  if (!t) return ''
  // Light phonetic cue — still the user's word, just a study hook.
  const soft = t.replace(/iable$/i, 'y-able').replace(/ous$/i, '-us')
  if (soft.toLowerCase() !== t.toLowerCase()) {
    return `"${soft}" — invent a picture that fits ${t}.`
  }
  return `"${t}" — invent a picture that fits.`
}

/** Format messy shorthand into tidy study markdown (exact words preserved). */
export function tidyShorthand(raw: string): TidyShorthandResult {
  const lines = raw.replace(/\r\n/g, '\n').split('\n')
  const parsed = lines.map(parseLine).filter(Boolean) as ParsedLine[]
  if (!parsed.length) {
    return { markdown: raw.trim() }
  }

  const defs = parsed.filter((p): p is Extract<ParsedLine, { kind: 'def' }> => p.kind === 'def')
  const roots = parsed.filter((p): p is Extract<ParsedLine, { kind: 'root' }> => p.kind === 'root')
  const raws = parsed.filter((p): p is Extract<ParsedLine, { kind: 'raw' }> => p.kind === 'raw')

  const out: string[] = []
  const primary = defs[0]?.term
  const headingTerm = primary ? titleCaseKeep(primary) : undefined

  if (headingTerm) {
    out.push(`## ${headingTerm}`)
    out.push('')
  }

  for (const d of defs) {
    const term = titleCaseKeep(d.term)
    out.push(`**${term}** → ${d.meaning}`)
    out.push('')
  }

  const withOpp = defs.filter((d) => d.opposite)
  if (withOpp.length) {
    out.push('### Comparison')
    out.push('')
    for (const d of withOpp) {
      out.push(`- **${titleCaseKeep(d.term)}:** ${d.meaning}`)
      out.push(`- **Opposite (${d.opposite}):** —`)
    }
    out.push('')
  }

  if (roots.length) {
    out.push('### Roots')
    out.push('')
    for (const r of roots) {
      if (r.gloss) out.push(`- **${r.label}** = ${r.gloss}`)
      else out.push(`- **${r.label}**`)
    }
    out.push('')
  }

  for (const r of raws) {
    out.push(r.text)
    out.push('')
  }

  const markdown = out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'

  return {
    markdown,
    primaryTerm: primary,
    mnemonicHint: primary ? mnemonicFromTerm(primary) : undefined,
  }
}
