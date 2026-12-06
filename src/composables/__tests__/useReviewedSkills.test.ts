import { defineComponent, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SkillSuggestion } from '@/types'
import { useReviewedSkills } from '../useReviewedSkills'

const { invoke, locked } = vi.hoisted(() => ({ invoke: vi.fn(), locked: { callback: () => {} } }))
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke }) }))
vi.mock('@/composables/useProfiles', () => ({ onProfileLocked: (fn: () => void) => { locked.callback = fn; return () => {} } }))

const local = { skill_id: 'rust', name: 'Rust', matched: 'Rust', score: 0.8 }
const result = {
  record: { decisions: [
    { skill_id: 'rust', relation: { value: 'required' } },
    { skill_id: 'sql', relation: { value: 'preferred' } },
    { skill_id: 'css', relation: { value: 'excluded' } },
  ] },
  names: { rust: 'Rust', sql: 'SQL', css: 'CSS' },
  evidence: { rust: 'Must use Rust.', sql: 'SQL is preferred.', css: 'CSS is out of scope.' },
}
function harness() {
  const source = ref('')
  const wrapper = mount(defineComponent({
    setup: () => ({ skills: useReviewedSkills(source, () => 'job_description', ref<SkillSuggestion[]>([local])) }),
    template: '<div />',
  }))
  return { source, wrapper }
}
beforeEach(() => invoke.mockReset())
describe('reviewing submitted skills', () => {
  it('preserves local scores and appends supported, quoted suggestions once', async () => {
    invoke.mockResolvedValue(result)
    const { source, wrapper } = harness()
    expect(invoke).not.toHaveBeenCalled()
    source.value = 'Job description'
    await flushPromises()
    expect(wrapper.vm.skills).toEqual([
      { ...local, matched: 'Must use Rust.' },
      { skill_id: 'sql', name: 'SQL', matched: 'SQL is preferred.', score: 0 },
    ])
    wrapper.unmount()
  })
  it.each(['edit', 'lock'])('discards a pending response after %s', async (event) => {
    let finish!: (value: typeof result) => void
    invoke.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const { source, wrapper } = harness()
    source.value = 'Job description'
    await flushPromises()
    if (event === 'lock') locked.callback()
    else source.value = ''
    finish(result)
    await flushPromises()
    expect(wrapper.vm.skills).toEqual([local])
    wrapper.unmount()
  })
  it('retains local results when the provider is unavailable or in shadow mode', async () => {
    invoke.mockRejectedValueOnce(new Error('Unavailable')).mockResolvedValueOnce({ record: null })
    const { source, wrapper } = harness()
    for (const text of ['First', 'Second']) {
      source.value = text
      await flushPromises()
      expect(wrapper.vm.skills).toEqual([local])
    }
    wrapper.unmount()
  })
})
