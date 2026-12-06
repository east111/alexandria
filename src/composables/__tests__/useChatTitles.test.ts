import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { ChatEvent, ChatMessage, ChatThread } from '@/types'

const mocks = vi.hoisted(() => ({
  invoke: vi.fn(),
  channels: [] as { onmessage: ((event: ChatEvent) => void) | null }[],
  settings: new Map<string, { value: unknown }>(),
  writes: [] as [string, unknown][],
}))

vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke: mocks.invoke }) }))
vi.mock('@/composables/useProfiles', () => ({ onProfileLocked: () => {} }))
vi.mock('@/composables/profileSession', () => ({ getProfileSessionToken: () => 'session' }))
vi.mock('@tauri-apps/api/core', () => ({
  Channel: class {
    onmessage: ((event: ChatEvent) => void) | null = null
    constructor() {
      mocks.channels.push(this)
    }
  },
}))
vi.mock('@/composables/useSettings', () => ({
  useSetting: (key: string) => {
    const stored = mocks.settings.get(key)
    const value = ref(stored ? stored.value : null)
    return {
      value: value.value,
      ref: value,
      set: async (next: unknown) => {
        mocks.writes.push([key, next])
        value.value = next
      },
      reset: async () => {},
    }
  },
}))

function thread(over: Partial<ChatThread> = {}): ChatThread {
  return {
    id: 't', title: "What is Bayes' rule?", title_origin: 'placeholder', mode: 'ask', connection_id: 'c1',
    model_id: null, revision: 1, reviewed_scope: null, created_at: '2026-12-06T09:00:00.000Z',
    updated_at: '2026-12-06T09:00:00.000Z', ...over,
  }
}

function message(id: string, role: 'user' | 'assistant'): ChatMessage {
  return {
    id, thread_id: 't', position: 0, role, reply_to: role === 'user' ? null : 'u', version: 1, content: '',
    status: 'complete', error: null, connection_id: null, connection_name: null, model_id: null, location: null,
    input_tokens: null, cached_input_tokens: null, output_tokens: null, sources: [], created_at: '', completed_at: null,
  }
}

/** A backend whose stored thread the test changes, as the run would. */
function backend() {
  const state = { thread: thread({ title: '' }), waitForRead: Promise.resolve() }
  mocks.invoke.mockImplementation(async (command: string) => {
    switch (command) {
      case 'chat_create_thread':
        return state.thread
      case 'chat_prepare_message':
        state.thread = thread()
        return { prepare_id: 'p', digest: 'd', requires_review: false, fits: true }
      case 'chat_start_run':
        return { run_id: 'r', thread_id: 't', user_message: message('u', 'user'), assistant_message: message('a', 'assistant'), existing: false }
      case 'chat_rename_thread':
        return state.thread
      case 'chat_get_thread': {
        const snapshot = state.thread
        await state.waitForRead
        return { thread: snapshot, messages: [], bindings: [], practice: [], memory_proposals: [], artifacts: [], active_run_id: null }
      }
      case 'chat_list_threads': {
        const snapshot = state.thread
        await state.waitForRead
        return [snapshot]
      }
      default:
        return undefined
    }
  })
  return state
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('automatic chat titles', () => {
  beforeEach(() => {
    vi.resetModules()
    mocks.invoke.mockReset()
    mocks.channels.length = 0
    mocks.settings.clear()
    mocks.writes.length = 0
  })

  it('shows the automatic title in the thread list once the run names the thread', async () => {
    const state = backend()
    const { useChat } = await import('../useChat')
    const chat = useChat()
    await chat.ask("What is Bayes' rule?")
    const channel = mocks.channels[0]!
    channel.onmessage?.({ run_id: 'r', thread_id: 't', seq: 1, kind: 'run_completed', finish: 'stop' })
    state.thread = thread({ title: 'Bayes rule basics', title_origin: 'automatic' })
    channel.onmessage?.({ run_id: 'r', thread_id: 't', seq: 2, kind: 'thread_titled', title: 'Bayes rule basics' })
    expect(chat.threads.value[0]?.title).toBe('Bayes rule basics')
    await flush()
    expect(chat.threads.value.map((t) => [t.title, t.title_origin])).toEqual([['Bayes rule basics', 'automatic']])
    expect(chat.thread.value?.title).toBe('Bayes rule basics')
  })

  it('keeps the automatic title when earlier history reads finish last', async () => {
    const state = backend()
    const { useChat } = await import('../useChat')
    const chat = useChat()
    await chat.ask("What is Bayes' rule?")
    let release = () => {}
    state.waitForRead = new Promise<void>((resolve) => { release = resolve })
    const channel = mocks.channels[0]!
    channel.onmessage?.({ run_id: 'r', thread_id: 't', seq: 1, kind: 'run_completed', finish: 'stop' })
    state.thread = thread({ title: 'Bayes rule basics', title_origin: 'automatic' })
    state.waitForRead = Promise.resolve()
    channel.onmessage?.({ run_id: 'r', thread_id: 't', seq: 2, kind: 'thread_titled', title: 'Bayes rule basics' })
    await flush()
    release()
    await flush()
    expect(chat.thread.value?.title).toBe('Bayes rule basics')
    expect(chat.threads.value[0]?.title).toBe('Bayes rule basics')
  })

  it('keeps a typed name when a title event arrives late', async () => {
    const state = backend()
    const { useChat } = await import('../useChat')
    const chat = useChat()
    await chat.ask("What is Bayes' rule?")
    state.thread = thread({ title: 'My notes', title_origin: 'typed' })
    await chat.renameThread('t', 'My notes')
    mocks.channels[0]!.onmessage?.({ run_id: 'r', thread_id: 't', seq: 2, kind: 'thread_titled', title: 'Bayes rule basics' })
    expect(chat.thread.value?.title).toBe('My notes')
    expect(chat.threads.value[0]?.title).toBe('My notes')
  })

  it('is on by default and the chat setting switches it off', async () => {
    const { useChat } = await import('../useChat')
    const chat = useChat()
    expect(chat.autoTitles.value).toBe(true)
    await chat.setAutoTitles(false)
    expect(mocks.writes).toEqual([['chat.auto_titles', false]])
    expect(chat.autoTitles.value).toBe(false)
  })

  it('reads a stored off', async () => {
    mocks.settings.set('chat.auto_titles', { value: false })
    const { useChat } = await import('../useChat')
    expect(useChat().autoTitles.value).toBe(false)
  })
})
