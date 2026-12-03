// Lesson configuration and scoring. No DOM and no three.js: unit-tested in quiz.test.js.

export const TYPES = {
  find: 'Find it',
  select: 'Select all',
  name: 'Name it',
  order: 'Put in order',
  assemble: 'Reassemble',
  pair: 'Pair the bases',
}
export const MAX_CHALLENGES = 30
/** Raw model bytes an author may attach. Base64 of this stays inside the host's 2 MB lesson limit. */
export const MAX_MODEL_BYTES = 1_400_000

const str = (value, max) =>
  typeof value === 'string' ? value.trim().slice(0, max) : ''
const ids = (value, max = 200) =>
  Array.isArray(value)
    ? [...new Set(value.filter((v) => typeof v === 'string' && v))].slice(0, max)
    : []

function model(raw) {
  if (raw?.builtin === 'anatomy') return { builtin: 'anatomy' }
  if (raw?.builtin === 'dna') {
    const out = { builtin: 'dna' }
    const sequence = str(raw.sequence, 24).toUpperCase()
    if (/^[ATGC]{4,24}$/.test(sequence)) out.sequence = sequence
    const length = (out.sequence ?? '').length
    const mismatch = Array.isArray(raw.mismatch)
      ? raw.mismatch.filter((i) => Number.isInteger(i) && i >= 0 && i < length)
      : []
    if (mismatch.length) out.mismatch = [...new Set(mismatch)]
    return out
  }
  if (
    typeof raw?.data === 'string' &&
    raw.data.length <= Math.ceil(MAX_MODEL_BYTES / 3) * 4 &&
    /^[a-z0-9]{2,5}$/.test(raw.format ?? '')
  )
    return {
      name: str(raw.name, 80) || 'Model',
      format: raw.format,
      data: raw.data,
      ...(raw.gzip === true && { gzip: true }),
    }
  return null
}

function challenge(raw) {
  if (!raw || !Object.hasOwn(TYPES, raw.type)) return null
  const out = { type: raw.type, prompt: str(raw.prompt, 300) }
  const explain = str(raw.explain, 300)
  if (explain) out.explain = explain
  const setup = {}
  for (const key of ['hide', 'ghost']) {
    const list = ids(raw.setup?.[key])
    if (list.length) setup[key] = list
  }
  for (const key of ['controls', 'toggles']) {
    const entries = Object.entries(raw.setup?.[key] ?? {}).filter(([, v]) =>
      key === 'controls' ? Number.isFinite(v) : typeof v === 'boolean',
    )
    if (entries.length) setup[key] = Object.fromEntries(entries.slice(0, 12))
  }
  // An empty setup is still a setup: it shows every part, whatever the model's usual view.
  if (raw.setup && typeof raw.setup === 'object') out.setup = setup
  switch (raw.type) {
    case 'find':
    case 'select':
    case 'order':
      out.answer = ids(raw.answer)
      if (out.answer.length < (raw.type === 'order' ? 2 : 1)) return null
      break
    case 'name':
      if (typeof raw.part !== 'string' || !raw.part) return null
      out.part = raw.part
      out.choices = ids(raw.choices, 6).map((c) => c.slice(0, 60))
      break
    case 'assemble':
      out.parts = ids(raw.parts, 12)
      if (out.parts.length < 2) return null
      break
    case 'pair':
      if (raw.rna === true) out.rna = true
      break
  }
  return out
}

/** Sanitised lesson configuration, or an empty lesson when the input is unusable. */
export function normalize(raw) {
  const out = { v: 1, model: model(raw?.model), parts: {}, challenges: [] }
  const intro = str(raw?.intro, 600)
  if (intro) out.intro = intro
  for (const [id, part] of Object.entries(raw?.parts ?? {}).slice(0, 500)) {
    const name = str(part?.name, 60),
      note = str(part?.note, 400)
    if (name || note)
      out.parts[id] = { ...(name && { name }), ...(note && { note }) }
  }
  if (Array.isArray(raw?.challenges))
    out.challenges = raw.challenges
      .map(challenge)
      .filter(Boolean)
      .slice(0, MAX_CHALLENGES)
  return out
}

/** Drop challenges that refer to parts this model does not have. */
export function playable(challenges, has, pairing) {
  return challenges.filter((c) => {
    if (c.type === 'pair') return pairing
    if (c.type === 'name') return has(c.part)
    return (c.answer ?? c.parts).every(has)
  })
}

/** Stable unique ids for the meshes of an uploaded model, in traversal order. */
export function partIds(names) {
  const seen = new Map()
  return names.map((name) => {
    const base =
      String(name ?? '')
        .trim()
        .replace(/\s+/g, ' ')
        .slice(0, 60) || 'part'
    const count = (seen.get(base) ?? 0) + 1
    seen.set(base, count)
    return count === 1 ? base : base + '#' + count
  })
}

/** Readable label from an exporter's node name ("Lung_L.001" → "Lung L"). */
export function partLabel(name) {
  const label = String(name ?? '')
    .replace(/[._-]\d+$/, '')
    .replace(/[_.]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/#\d+$/, '')
    .trim()
  return label ? label[0].toUpperCase() + label.slice(1) : 'Part'
}

export function gradeSelection(selected, answer) {
  const want = new Set(answer)
  const correct = selected.filter((id) => want.has(id)).length
  const extra = selected.length - correct
  return {
    correct,
    extra,
    missing: want.size - correct,
    exact: extra === 0 && correct === want.size,
  }
}

/** 3 = first try, unaided. 2 = a slip or a hint. 1 = got there. 0 = answer shown. */
export function stars({ mistakes = 0, hints = 0, revealed = false }) {
  if (revealed) return 0
  const slips = mistakes + hints
  return slips === 0 ? 3 : slips <= 2 ? 2 : 1
}

export function total(results, count) {
  if (!count) return 0
  let sum = 0
  for (let i = 0; i < count; i++) sum += results[i] ?? 0
  return sum / (3 * count)
}

const PAIRS = { A: 'T', T: 'A', G: 'C', C: 'G' }
export const complement = (base, rna = false) =>
  rna && base === 'A' ? 'U' : PAIRS[base]

/** Deterministic shuffle, so a reopened lesson shows the same choices. */
export function shuffle(list, seed) {
  const out = [...list]
  let state = (seed + 1) * 0x9e3779b1
  for (let i = out.length - 1; i > 0; i--) {
    state = Math.imul(state ^ (state >>> 15), 0x2c1b3c6d)
    state = Math.imul(state ^ (state >>> 12), 0x297a2d39)
    const j = ((state ^ (state >>> 15)) >>> 0) % (i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** The right name plus up to three wrong ones, preferring the author's choices. */
export function choices(correct, authored, others, seed) {
  const wrong = [...new Set([...authored, ...shuffle(others, seed)])].filter(
    (name) => name && name.toLowerCase() !== correct.toLowerCase(),
  )
  return shuffle([correct, ...wrong.slice(0, 3)], seed + 7)
}

/** Push bytes through a compression or decompression stream. */
async function through(bytes, transform) {
  const writer = transform.writable.getWriter()
  // A failure surfaces on the reading side; these only keep it from going unhandled.
  writer.write(bytes).catch(() => {})
  writer.close().catch(() => {})
  const chunks = []
  let size = 0
  const reader = transform.readable.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.length
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

/** Model bytes as the lesson stores them: base64, gzipped when that is smaller. */
export async function pack(bytes) {
  let gzip = false
  if (typeof CompressionStream !== 'undefined') {
    const zipped = await through(bytes, new CompressionStream('gzip'))
    if (zipped.length < bytes.length) {
      bytes = zipped
      gzip = true
    }
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { data: btoa(binary), gzip, size: bytes.length }
}

export async function unpack({ data, gzip }) {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
  if (!gzip) return bytes
  if (typeof DecompressionStream === 'undefined')
    throw Error('This device cannot open compressed models.')
  return through(bytes, new DecompressionStream('gzip'))
}
