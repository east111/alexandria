import { expect, it } from 'vitest'
import {
  MAX_CHALLENGES,
  choices,
  complement,
  gradeSelection,
  normalize,
  pack,
  partIds,
  partLabel,
  playable,
  shuffle,
  stars,
  total,
  unpack,
} from './quiz.js'

it('keeps well-formed lessons and drops what a learner could not play', () => {
  const lesson = normalize({
    model: { builtin: 'dna', sequence: 'atgc', mismatch: [1, 9, 1] },
    intro: '  Hello  ',
    parts: { a: { name: ' Lid ' }, b: {} },
    challenges: [
      { type: 'find', prompt: 'p', answer: ['a', 'a', 3], explain: ' why ' },
      { type: 'find', answer: [] },
      { type: 'order', answer: ['a'] },
      { type: 'name', part: 'a', choices: ['x'] },
      { type: 'assemble', parts: ['a'] },
      { type: 'pair', rna: true },
      { type: 'essay' },
      { type: 'select', answer: ['a'], setup: { hide: ['b'], controls: { twist: 0, bad: 'x' }, toggles: { colour: false } } },
      { type: 'select', answer: ['a'], setup: {} },
    ],
  })
  expect(lesson.model).toEqual({ builtin: 'dna', sequence: 'ATGC', mismatch: [1] })
  expect(lesson.intro).toBe('Hello')
  expect(lesson.parts).toEqual({ a: { name: 'Lid' } })
  expect(lesson.challenges).toEqual([
    { type: 'find', prompt: 'p', answer: ['a'], explain: 'why' },
    { type: 'name', prompt: '', part: 'a', choices: ['x'] },
    { type: 'pair', prompt: '', rna: true },
    { type: 'select', prompt: '', answer: ['a'], setup: { hide: ['b'], controls: { twist: 0 }, toggles: { colour: false } } },
    // An empty setup survives: it means "show every part".
    { type: 'select', prompt: '', answer: ['a'], setup: {} },
  ])
})

it('rejects unusable models and caps the challenge count', () => {
  expect(normalize(null)).toEqual({ v: 1, model: null, parts: {}, challenges: [] })
  expect(normalize({ model: { builtin: 'dna', sequence: 'ATXG' } }).model).toEqual({ builtin: 'dna' })
  expect(normalize({ model: { name: 'a.exe', format: '../x', data: 'AAAA' } }).model).toBeNull()
  expect(normalize({ model: { name: 'a.glb', format: 'glb', data: 'A'.repeat(2_000_000) } }).model).toBeNull()
  expect(normalize({ model: { format: 'glb', data: 'AAAA', gzip: true } }).model).toEqual({ name: 'Model', format: 'glb', data: 'AAAA', gzip: true })
  const many = Array.from({ length: 40 }, () => ({ type: 'pair' }))
  expect(normalize({ challenges: many }).challenges).toHaveLength(MAX_CHALLENGES)
})

it('offers only challenges the loaded model can answer', () => {
  const { challenges } = normalize({
    challenges: [
      { type: 'find', answer: ['a'] },
      { type: 'find', answer: ['a', 'gone'] },
      { type: 'name', part: 'gone' },
      { type: 'assemble', parts: ['a', 'b'] },
      { type: 'pair' },
    ],
  })
  const has = (id) => id === 'a' || id === 'b'
  expect(playable(challenges, has, false).map((c) => c.type)).toEqual(['find', 'assemble'])
  expect(playable(challenges, has, true).map((c) => c.type)).toEqual(['find', 'assemble', 'pair'])
})

it('names the meshes of an uploaded model', () => {
  expect(partIds(['Lung', 'Lung', '', ' Heart  Wall ', null])).toEqual(['Lung', 'Lung#2', 'part', 'Heart Wall', 'part#2'])
  expect(partLabel('Lung_L.001')).toBe('Lung L')
  expect(partLabel('leftVentricle#2')).toBe('Left Ventricle')
  expect(partLabel('')).toBe('Part')
})

it('grades selections and awards stars', () => {
  expect(gradeSelection(['a', 'b', 'x'], ['a', 'b', 'c'])).toEqual({ correct: 2, extra: 1, missing: 1, exact: false })
  expect(gradeSelection(['b', 'a'], ['a', 'b']).exact).toBe(true)
  expect(stars({})).toBe(3)
  expect(stars({ mistakes: 1, hints: 1 })).toBe(2)
  expect(stars({ mistakes: 3 })).toBe(1)
  expect(stars({ revealed: true })).toBe(0)
  expect(total([3, 0, null], 3)).toBeCloseTo(1 / 3)
  expect(total([], 0)).toBe(0)
})

it('pairs bases as DNA and as RNA', () => {
  expect(['A', 'T', 'G', 'C'].map((b) => complement(b))).toEqual(['T', 'A', 'C', 'G'])
  expect(['A', 'T', 'G', 'C'].map((b) => complement(b, true))).toEqual(['U', 'A', 'C', 'G'])
})

it('builds stable answer choices', () => {
  const others = ['Spleen', 'Stomach', 'Kidney', 'Heart', 'liver']
  const first = choices('Liver', ['Pancreas'], others, 2)
  expect(first).toEqual(choices('Liver', ['Pancreas'], others, 2))
  expect(first).toHaveLength(4)
  expect(first).toContain('Liver')
  expect(first).toContain('Pancreas')
  expect(first).not.toContain('liver')
  expect([...shuffle([1, 2, 3, 4], 5)].sort()).toEqual([1, 2, 3, 4])
})

it('round-trips model bytes through the lesson encoding', async () => {
  const bytes = new TextEncoder().encode('v 0 0 0\n'.repeat(500))
  const packed = await pack(bytes)
  expect(packed.gzip).toBe(true)
  expect(packed.size).toBeLessThan(bytes.length)
  expect([...(await unpack(packed))]).toEqual([...bytes])
  const tiny = new Uint8Array([1, 2, 3])
  expect([...(await unpack(await pack(tiny)))]).toEqual([1, 2, 3])
})
