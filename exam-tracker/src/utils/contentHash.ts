/**
 * Deterministic checksums for dirty-checking before cloud / Drive writes.
 * Prefer SHA-256; fall back to FNV-1a when SubtleCrypto is unavailable.
 */

function fnv1a(str: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** Stable JSON: sorted object keys, arrays as-is. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`
  }
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).sort()
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
    .join(',')}}`
}

export async function hashPayload(value: unknown): Promise<string> {
  const json = stableStringify(value)
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const buf = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(json),
      )
      return [...new Uint8Array(buf)]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
        .slice(0, 32)
    }
  } catch {
    /* fall through */
  }
  return fnv1a(json) + fnv1a(json.split('').reverse().join(''))
}

/** Fast sync fingerprint for PDF marks sidecar (strokes + bookmarks + notes). */
export async function hashPdfMarks(input: {
  strokes: unknown
  bookmarks: unknown
  notes: unknown
}): Promise<string> {
  return hashPayload({
    strokes: input.strokes,
    bookmarks: input.bookmarks,
    notes: input.notes,
  })
}
