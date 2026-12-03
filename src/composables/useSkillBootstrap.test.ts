import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_DOCUMENT_BYTES, useSkillBootstrap } from './useSkillBootstrap'

// Reading a picked document: what is stored as evidence and what text comes
// back, for files the extractor can and cannot read.

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())
vi.mock('./useLocalApi', () => ({ useLocalApi: () => ({ invoke }) }))

const fs = vi.hoisted(() => ({
  stat: vi.fn<(path: string) => Promise<{ size: number }>>(),
  readFile: vi.fn<(path: string) => Promise<Uint8Array>>(),
}))
vi.mock('@tauri-apps/plugin-fs', () => fs)

function respond(handlers: Record<string, (args?: Record<string, unknown>) => unknown>) {
  invoke.mockImplementation(async (command, args) => {
    const handler = handlers[command]
    if (!handler) throw new Error(`unexpected command ${command}`)
    return handler(args)
  })
}

beforeEach(() => {
  invoke.mockReset()
  fs.stat.mockReset()
  fs.readFile.mockReset()
})

describe('useSkillBootstrap.readFile', () => {
  it('returns the extracted text and the stored hash', async () => {
    fs.stat.mockResolvedValue({ size: 5 })
    fs.readFile.mockResolvedValue(new Uint8Array([104, 101, 108, 108, 111]))
    respond({
      content_add: () => ({ hash: 'h1', size: 5 }),
      bootstrap_extract_text: () => 'hello',
    })
    expect(await useSkillBootstrap().readFile('/docs/cv.txt')).toEqual({
      path: '/docs/cv.txt',
      hash: 'h1',
      size: 5,
      text: 'hello',
    })
  })

  it('keeps an unreadable file within the limit as evidence, with no text', async () => {
    fs.stat.mockResolvedValue({ size: 3 })
    fs.readFile.mockResolvedValue(new Uint8Array([37, 80, 68]))
    respond({
      content_add: () => ({ hash: 'h2', size: 3 }),
      bootstrap_extract_text: () => {
        throw new Error("couldn't read text from this file")
      },
    })
    const picked = await useSkillBootstrap().readFile('/docs/scan.pdf')
    expect(picked).toEqual({ path: '/docs/scan.pdf', hash: 'h2', size: 3, text: '' })
    expect(invoke).toHaveBeenCalledWith('content_add', { data: [37, 80, 68] })
  })

  it('refuses a file over the limit before reading it', async () => {
    fs.stat.mockResolvedValue({ size: MAX_DOCUMENT_BYTES + 1 })
    const picked = await useSkillBootstrap().readFile('/docs/huge.pdf')
    expect(picked).toEqual({ path: '/docs/huge.pdf', size: MAX_DOCUMENT_BYTES + 1, text: '' })
    expect(fs.readFile).not.toHaveBeenCalled()
    expect(invoke).not.toHaveBeenCalled()
  })

  it('refuses an oversized file when its size is only known after reading', async () => {
    fs.stat.mockRejectedValue(new Error('stat unsupported for this path'))
    fs.readFile.mockResolvedValue(new Uint8Array(MAX_DOCUMENT_BYTES + 1))
    const picked = await useSkillBootstrap().readFile('content://picked/1')
    expect(picked).toEqual({ path: 'content://picked/1', size: MAX_DOCUMENT_BYTES + 1, text: '' })
    expect(invoke).not.toHaveBeenCalled()
  })
})
