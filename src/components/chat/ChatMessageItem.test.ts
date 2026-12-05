import { expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import ChatMessageItem from './ChatMessageItem.vue'
import en from '@/locales/en/chat.json'
import type { ChatMessage } from '@/types'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))

function answer(usage: Partial<ChatMessage>): ChatMessage {
  return {
    id: 'a1', thread_id: 't', position: 0, role: 'assistant', reply_to: 'u1', version: 1,
    content: 'Because events are rare.', status: 'complete', error: null, connection_id: 'c1',
    connection_name: 'Mine', model_id: 'small-model', location: 'remote', input_tokens: null,
    output_tokens: null, cached_input_tokens: null, sources: [], created_at: '', completed_at: '',
    ...usage,
  }
}

function usageLine(message: ChatMessage): string {
  const wrapper = mount(ChatMessageItem, {
    props: { message, latest: true },
    global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en: { chat: en } } })] },
  })
  const text = wrapper.get('.chat-attr').text()
  wrapper.unmount()
  return text
}

it('shows the cached part of the input when the provider reported it', () => {
  const line = usageLine(answer({ input_tokens: 2006, output_tokens: 300, cached_input_tokens: 1920 }))
  expect(line).toContain('2,006 in · 300 out')
  expect(line).toContain('1,920 cached')
})

it('adds nothing about caching when the provider reported none', () => {
  const line = usageLine(answer({ input_tokens: 2006, output_tokens: 300 }))
  expect(line).toContain('2,006 in · 300 out')
  expect(line).not.toContain('cached')
  expect(usageLine(answer({ input_tokens: 2006, output_tokens: 300, cached_input_tokens: 0 }))).not.toContain('cached')
})

it('shows no usage when none was reported', () => {
  const line = usageLine(answer({}))
  expect(line).not.toMatch(/ in · | out|cached/)
})
