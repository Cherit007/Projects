/**
 * Sanity-check media/Q&A reorder helper used by drag-drop.
 * Run: node scripts/verify-note-block-move.mjs
 */
function emptyText(id = `t-${Math.random().toString(36).slice(2, 8)}`) {
  return { id, type: 'text', text: '', html: '' }
}

function isBlankTextBlock(b) {
  return b.type === 'text' && !String(b.text || '').trim()
}

function compactNoteBlocks(blocks) {
  const stripped = []
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i]
    const next = blocks[i + 1]
    if (
      i > 0 &&
      isBlankTextBlock(b) &&
      (next?.type === 'image' || next?.type === 'qa')
    ) {
      continue
    }
    stripped.push(b)
  }
  const ensured = []
  for (let i = 0; i < stripped.length; i++) {
    const b = stripped[i]
    ensured.push(b)
    if (b.type !== 'image' && b.type !== 'qa') continue
    const next = stripped[i + 1]
    if (next?.type === 'image' || next?.type === 'qa') continue
    if (next?.type === 'text') continue
    ensured.push(emptyText())
  }
  const collapsed = []
  for (const b of ensured) {
    const prev = collapsed[collapsed.length - 1]
    if (isBlankTextBlock(b) && prev && isBlankTextBlock(prev)) continue
    collapsed.push(b)
  }
  return collapsed
}

function moveMediaBlockToIndex(blocks, blockId, insertIndex) {
  const from = blocks.findIndex((b) => b.id === blockId)
  if (from < 0) return blocks
  const block = blocks[from]
  if (block.type === 'text') return blocks
  const without = blocks.filter((b) => b.id !== blockId)
  let idx = insertIndex
  if (from < insertIndex) idx -= 1
  idx = Math.max(0, Math.min(without.length, idx))
  if (without[0]?.type === 'text') idx = Math.max(1, idx)
  if (idx === from) return blocks
  return compactNoteBlocks([
    ...without.slice(0, idx),
    block,
    ...without.slice(idx),
  ])
}

function qa(id) {
  return { id, type: 'qa', qa: { questionText: id, answerText: id } }
}
function img(id) {
  return {
    id,
    type: 'image',
    collapsed: false,
    image: { dataUrl: 'data:image/png;base64,xx', caption: id },
  }
}

const base = [
  emptyText('t0'),
  qa('qa1'),
  emptyText('t1'),
  img('img1'),
  emptyText('t2'),
  qa('qa2'),
  emptyText('t3'),
]

let fails = 0
function ok(label) {
  console.log(`ok  ${label}`)
}
function fail(label, detail) {
  console.error(`FAIL ${label}`, detail || '')
  fails++
}

{
  const next = moveMediaBlockToIndex(base, 'qa2', 1)
  const qi = next.findIndex((b) => b.id === 'qa2')
  const q1 = next.findIndex((b) => b.id === 'qa1')
  if (qi >= 0 && q1 >= 0 && qi < q1) ok('move qa2 above qa1')
  else fail('move qa2 above qa1', next.map((b) => b.id))
}

{
  const next = moveMediaBlockToIndex(base, 'qa2', 0)
  if (next[0]?.type === 'text' && next[1]?.id === 'qa2') ok('clamp media below title')
  else fail('clamp media below title', next.map((b) => b.id || b.type))
}

{
  const imgIdx = base.findIndex((b) => b.id === 'img1')
  const next = moveMediaBlockToIndex(base, 'qa1', imgIdx + 1)
  const q1 = next.findIndex((b) => b.id === 'qa1')
  const im = next.findIndex((b) => b.id === 'img1')
  if (im >= 0 && q1 > im) ok('move qa1 below img1')
  else fail('move qa1 below img1', next.map((b) => b.id))
}

{
  const from = base.findIndex((b) => b.id === 'img1')
  const next = moveMediaBlockToIndex(base, 'img1', from)
  if (next === base) ok('no-op same index')
  else fail('no-op same index')
}

{
  const next = moveMediaBlockToIndex(base, 'missing', 0)
  if (next === base) ok('unknown id')
  else fail('unknown id')
}

if (fails) {
  console.error(`\n${fails} failure(s)`)
  process.exit(1)
}
console.log('\nall note-block move checks passed')
