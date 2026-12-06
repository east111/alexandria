import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { createI18n } from 'vue-i18n'
import ChatConnectionForm from '../chat/ChatConnectionForm.vue'
import en from '@/locales/en'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }))

vi.mock('@/composables/useProviderSignIn', async (original) => ({
  ...(await original<typeof import('@/composables/useProviderSignIn')>()),
  useProviderSignIn: () => ({
    available: false,
    codeAvailable: false,
    signingIn: ref(null),
    signIn: vi.fn(),
    startCode: vi.fn(),
    finishCode: vi.fn(),
    cancel: vi.fn(),
    openPage: vi.fn(),
    disconnect: vi.fn(),
  }),
}))
vi.mock('@/composables/useAccountStatus', () => ({ useAccountStatus: () => ({ isMinor: ref(false) }) }))
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke }) }))

const render = () =>
  mount(ChatConnectionForm, {
    global: { plugins: [createI18n({ legacy: false, locale: 'en', messages: { en } })] },
  })

async function openStep(w: ReturnType<typeof render>, title: string) {
  const btn = w.findAll('button').find((b) => b.text().includes(title))
  expect(btn, `step button ${title}`).toBeDefined()
  await btn!.trigger('click')
}

beforeEach(() => {
  invoke.mockReset()
})

describe('suggesting a small model during connection setup', () => {
  it('shows the suggestion for a new connection when a small model is listed, and lets the user pick it or another model', async () => {
    invoke.mockResolvedValue({
      models: ['claude-opus-5-5', 'claude-haiku-5-5', 'claude-sonnet-5-5'],
      suggested: 'claude-haiku-5-5',
    })
    const w = render()
    await openStep(w, 'Use an API key')
    await w.find('input[type="password"]').setValue('sk-ant-test')

    const listBtn = w.find('[data-list-models]')
    expect(listBtn.exists()).toBe(true)
    await listBtn.trigger('click')
    await flushPromises()

    expect(invoke).toHaveBeenCalledWith('chat_preview_models', {
      endpoint: 'https://api.anthropic.com/v1',
      location: 'cloud',
      protocol: 'anthropic',
      apiKey: 'sk-ant-test',
    })

    const suggestion = w.find('[data-model-suggestion]')
    expect(suggestion.exists()).toBe(true)
    expect(suggestion.text()).toContain('claude-haiku-5-5')
    expect(w.get('[data-model-input]').attributes('placeholder')).toBe('claude-haiku-5-5')
    expect((w.get('[data-model-input]').element as HTMLInputElement).value).toBe('')
    expect(suggestion.text()).toContain('Good for everyday tutoring and chat; costs less')

    // Picking a different model from the listing fills the model input and dismisses the suggestion.
    const other = w.findAll('[data-model-option]').find((b) => b.text() === 'claude-sonnet-5-5')
    expect(other).toBeDefined()
    await other!.trigger('click')
    expect((w.find('[data-model-input]').element as HTMLInputElement).value).toBe('claude-sonnet-5-5')
    expect(w.find('[data-model-suggestion]').exists()).toBe(false)
  })

  it('lists a local connection without sending the key from an abandoned cloud setup', async () => {
    invoke.mockResolvedValue({ models: [], suggested: null })
    const w = render()
    await openStep(w, 'Use an API key')
    await w.get('input[type="password"]').setValue('cloud-key')
    await openStep(w, 'Back')
    await openStep(w, 'Run a model yourself')
    await w.get('[data-list-models]').trigger('click')
    expect(invoke).toHaveBeenCalledWith('chat_preview_models', expect.objectContaining({ apiKey: null }))
  })

  it('uses the suggested model when the user accepts it', async () => {
    invoke.mockResolvedValue({
      models: ['llama3.1:70b', 'llama3.2:3b'],
      suggested: 'llama3.2:3b',
    })
    const w = render()
    await openStep(w, 'Run a model yourself')

    await w.find('[data-list-models]').trigger('click')
    await flushPromises()

    expect(invoke).toHaveBeenCalledWith('chat_preview_models', {
      endpoint: 'http://localhost:11434/v1',
      location: 'local',
      protocol: 'compatible',
      apiKey: null,
    })

    const suggestion = w.find('[data-model-suggestion]')
    expect(suggestion.exists()).toBe(true)
    expect(suggestion.text()).toContain('llama3.2:3b')

    await suggestion.find('button').trigger('click')
    expect((w.find('[data-model-input]').element as HTMLInputElement).value).toBe('llama3.2:3b')
    expect(w.find('[data-model-suggestion]').exists()).toBe(false)
  })

  it('does not show the suggestion or change the model when the user has already chosen one', async () => {
    invoke.mockResolvedValue({
      models: ['llama3.1:70b', 'llama3.2:3b'],
      suggested: 'llama3.2:3b',
    })
    const w = render()
    await openStep(w, 'Run a model yourself')

    const modelInput = w.find('[data-model-input]')
    await modelInput.setValue('llama3.1:70b')

    await w.find('[data-list-models]').trigger('click')
    await flushPromises()

    expect((modelInput.element as HTMLInputElement).value).toBe('llama3.1:70b')
    expect(w.find('[data-model-suggestion]').exists()).toBe(false)
    expect(w.findAll('[data-model-option]').map((b) => b.text())).toEqual(['llama3.1:70b', 'llama3.2:3b'])
  })

  it('shows no suggestion when the listing has no small model', async () => {
    invoke.mockResolvedValue({
      models: ['claude-opus-5-5', 'claude-sonnet-5-5'],
      suggested: null,
    })
    const w = render()
    await openStep(w, 'Use an API key')
    await w.find('input[type="password"]').setValue('sk-ant-test')
    await w.find('[data-list-models]').trigger('click')
    await flushPromises()

    expect(w.find('[data-model-suggestion]').exists()).toBe(false)
    expect(w.findAll('[data-model-option]').map((b) => b.text())).toEqual(['claude-opus-5-5', 'claude-sonnet-5-5'])
  })
})
