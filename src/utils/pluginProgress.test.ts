import { expect, it } from 'vitest'
import { parsePluginProgress } from './pluginProgress'

it('keeps a well-formed request', () => {
  expect(
    parsePluginProgress({ title: 'Getting ready', detail: 'Step 2 of 4', step: 1, steps: 4 }),
  ).toEqual({ title: 'Getting ready', detail: 'Step 2 of 4', fraction: null, step: 1, steps: 4 })
})

it('clears the card without a title', () => {
  expect(parsePluginProgress(null)).toBeNull()
  expect(parsePluginProgress({ detail: 'x' })).toBeNull()
  expect(parsePluginProgress({ title: '   ' })).toBeNull()
})

it('caps text and clamps numbers from an untrusted plugin', () => {
  const p = parsePluginProgress({
    title: 'x'.repeat(200),
    detail: 'a\n\n b',
    fraction: 7,
    step: 99,
    steps: 400,
  })!
  expect(p.title).toHaveLength(80)
  expect(p.detail).toBe('a b')
  expect(p.fraction).toBe(1)
  expect(p.steps).toBe(12)
  expect(p.step).toBe(11)
  expect(parsePluginProgress({ title: 't', step: 0, steps: 1 })!.steps).toBeNull()
  expect(parsePluginProgress({ title: 't', fraction: Number.NaN })!.fraction).toBeNull()
})
