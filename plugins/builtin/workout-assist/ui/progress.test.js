import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8')

let openDetector = () => new Promise(() => {})
vi.mock('./vendor/movenet.js', () => ({ openDetector: () => openDetector() }))

afterEach(() => {
  vi.resetModules()
  delete window.alex
})

const progress = []
async function openLesson() {
  document.documentElement.innerHTML = read('index.html')
  let host = () => {}
  progress.length = 0
  window.alex = {
    progress: async (info) => void progress.push(info),
    onHost: (fn) => (host = fn),
    ready: () => {},
    requestCapability: async () => ({ granted: true }),
    complete: async () => {},
  }
  HTMLCanvasElement.prototype.getContext = () =>
    new Proxy({}, { get: () => () => {} })
  await import('./app.js')
  host({
    type: 'init',
    payload: { mode: 'author', content: {}, granted_capabilities: ['camera'] },
  })
}

const $ = (id) => document.getElementById(id)
const settle = () => new Promise((resolve) => setTimeout(resolve))

it("shows each start-up step on the host's progress card, then a failure in the error tone", async () => {
  let finishPreparing
  openDetector = () => new Promise((resolve) => (finishPreparing = resolve))
  navigator.mediaDevices = {
    getUserMedia: async () => {
      throw Error('Camera unavailable.')
    },
  }
  await openLesson()

  $('start').click()
  await settle()
  expect(progress.map((p) => p?.step)).toEqual([0, 1, 2])
  expect(progress.at(-1)).toEqual({
    title: 'Getting pose tracking ready',
    detail: 'Step 3 of 4: Preparing the model on this device…',
    step: 2,
    steps: 4,
  })
  expect($('start').hidden).toBe(true)

  finishPreparing({ close() {} })
  await settle()
  expect(progress.at(-1)).toBeNull()
  expect($('start').hidden).toBe(false)
  expect($('status').textContent).toBe('Camera unavailable.')
  expect($('status').dataset.tone).toBe('error')
})
