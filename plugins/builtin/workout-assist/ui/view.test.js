import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')

it("mirrors only the learner's picture, so the coach video reads as recorded", () => {
  document.documentElement.innerHTML = read('index.html')
  const style = document.createElement('style')
  style.textContent = read('style.css')
  document.head.append(style)
  const transform = (id) =>
    getComputedStyle(document.getElementById(id)).transform
  for (const id of ['clip', 'target'])
    expect(transform(id)).not.toMatch(/scaleX\(-1\)/)
  for (const id of ['camera', 'live'])
    expect(transform(id)).toBe('scaleX(-1)')
})
