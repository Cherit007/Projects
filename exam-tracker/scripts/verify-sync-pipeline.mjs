/**
 * Verification for storage / Drive sync pipeline invariants.
 * Run: node exam-tracker/scripts/verify-sync-pipeline.mjs
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v)).join(',')}]`
  }
  const keys = Object.keys(value).sort()
  return `{${keys
    .filter((k) => value[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`)
    .join(',')}}`
}

function hashPayload(value) {
  return createHash('sha256').update(stableStringify(value)).digest('hex').slice(0, 32)
}

// 1. Dirty-check: identical marks → same hash
const marksA = {
  strokes: [{ id: 's1', points: [[1, 2]] }],
  bookmarks: [{ id: 'b1', page: 1 }],
  notes: [],
}
const marksB = {
  bookmarks: [{ id: 'b1', page: 1 }],
  strokes: [{ id: 's1', points: [[1, 2]] }],
  notes: [],
}
assert.equal(hashPayload(marksA), hashPayload(marksB), 'key-order independent hash')

// 2. Dirty-check: changed stroke → different hash
const marksC = {
  strokes: [{ id: 's1', points: [[1, 3]] }],
  bookmarks: [{ id: 'b1', page: 1 }],
  notes: [],
}
assert.notEqual(hashPayload(marksA), hashPayload(marksC), 'detect mark change')

// 3. Upload queue concurrency model
let active = 0
let maxActive = 0
const waiters = []
const CONCURRENCY = 1
async function withSlot(fn) {
  if (active >= CONCURRENCY) {
    await new Promise((r) => waiters.push(r))
  }
  active += 1
  maxActive = Math.max(maxActive, active)
  try {
    return await fn()
  } finally {
    active -= 1
    const n = waiters.shift()
    if (n) n()
  }
}
const started = []
await Promise.all(
  [1, 2, 3].map((i) =>
    withSlot(async () => {
      started.push(i)
      await new Promise((r) => setTimeout(r, 20))
      return i
    }),
  ),
)
assert.equal(maxActive, 1, 'upload concurrency capped at 1')
assert.deepEqual(started, [1, 2, 3], 'sequential order with concurrency 1')

// 4. Inflight dedupe by name
const inflight = new Map()
let createCount = 0
async function uploadOnce(name) {
  if (inflight.has(name)) return inflight.get(name)
  const p = (async () => {
    createCount += 1
    await new Promise((r) => setTimeout(r, 15))
    return `id_${name}`
  })().finally(() => inflight.delete(name))
  inflight.set(name, p)
  return p
}
const [a, b] = await Promise.all([uploadOnce('pdf_x'), uploadOnce('pdf_x')])
assert.equal(a, b)
assert.equal(createCount, 1, 'parallel same-name uploads coalesce')

// 5. Marks-only path decision
function choosePath(meta, marksHash) {
  if (meta.storagePath && meta.marksSyncHash === marksHash) return 'skip'
  if (meta.storagePath) return 'marks-only'
  return 'full-binary'
}
assert.equal(
  choosePath({ storagePath: 'gdrive:abc', marksSyncHash: 'h1' }, 'h1'),
  'skip',
)
assert.equal(
  choosePath({ storagePath: 'gdrive:abc', marksSyncHash: 'h1' }, 'h2'),
  'marks-only',
)
assert.equal(choosePath({}, 'h1'), 'full-binary')

console.log('verify-sync-pipeline: all checks passed')
