import { describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import QuizEngine from './QuizEngine.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
const invoke = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke }) }))

function render(points?: number, enrollmentId?: string) {
  return mount(QuizEngine, {
    props: { enrollmentId, contentCid: null, elementId: 'quiz', contentInline: JSON.stringify({ questions: [
      { id: 'q1', type: 'single_choice', prompt: 'Read a resource?', options: ['GET', 'DELETE'], correct_indices: [0], points },
    ] }) },
    global: { mocks: { $t: (key: string) => key } },
  })
}

describe('authored quizzes', () => {
  it('grades legacy editor questions without points as one point each', async () => {
    const wrapper = render()
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text().includes('GET'))!.trigger('click')
    await wrapper.findAll('button').find(button => button.text().includes('courses.quiz.submit'))!.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('complete')?.[0]?.[0]).toMatchObject({ score: 1, earned_points: 1, total_points: 1, passed: true })
    wrapper.unmount()
  })

  it('rejects invalid point weights without emitting a completion', async () => {
    const wrapper = render(-1)
    await flushPromises()
    expect(wrapper.text()).toContain('courses.quiz.parseError')
    expect(wrapper.emitted('complete')).toBeUndefined()
    wrapper.unmount()
  })

  it('allows a failed attempt to be retried only before course completion', async () => {
    const wrapper = render()
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text().includes('DELETE'))!.trigger('click')
    await wrapper.findAll('button').find(button => button.text().includes('courses.quiz.submit'))!.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('common.actions.retry')
    await wrapper.setProps({ readOnly: true })
    expect(wrapper.text()).not.toContain('common.actions.retry')
    wrapper.unmount()
  })
})

it('records the same pre-answer quiz ID and locks a fresh private ID for a retry', async () => {
  invoke.mockImplementation(async (cmd: string) => cmd === 'guardian_preview_assessment_disclosure' ? [] : null)
  const wrapper = render(1, 'enrolled')
  await flushPromises()
  const lock = () => invoke.mock.calls.filter(([cmd]) => cmd === 'guardian_lock_assessment_disclosure')
  expect(lock()).toHaveLength(1)
  const attemptId = lock()[0]![1].attemptId
  await wrapper.findAll('button').find(b => b.text().includes('DELETE'))!.trigger('click')
  await wrapper.findAll('button').find(b => b.text().includes('courses.quiz.submit'))!.trigger('click')
  await flushPromises()
  expect(invoke).toHaveBeenCalledWith('record_element_submission', expect.objectContaining({ attemptId }))
  await wrapper.findAll('button').find(b => b.text().includes('common.actions.retry'))!.trigger('click')
  await flushPromises()
  expect(lock()[1]![1]).toMatchObject({ isPractice: true, entries: [] })
  expect(lock()[1]![1].attemptId).not.toBe(attemptId)
  wrapper.unmount()
})

it('retries a failed save with the frozen ID and answer payload before marking the lesson complete', async () => {
  let fail = true
  invoke.mockClear()
  invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'guardian_preview_assessment_disclosure') return []
    if (cmd === 'record_element_submission' && fail) throw new Error('Save interrupted')
    return null
  })
  const wrapper = render(1, 'enrolled')
  await flushPromises()
  await wrapper.findAll('button').find(b => b.text().includes('GET'))!.trigger('click')
  await wrapper.findAll('button').find(b => b.text().includes('courses.quiz.submit'))!.trigger('click')
  await flushPromises()
  expect(wrapper.text()).toContain('Save interrupted')
  expect(wrapper.emitted('complete')).toBeUndefined()
  fail = false
  await wrapper.get('[data-retry-save]').trigger('click')
  await flushPromises()
  const saves = invoke.mock.calls.filter(([cmd]) => cmd === 'record_element_submission')
  expect(saves).toHaveLength(2)
  expect(saves[1]).toEqual(saves[0])
  expect(wrapper.emitted('complete')).toHaveLength(1)
})

it('offers the graded-item count before the first ordinary quiz answer', async () => {
  invoke.mockImplementation(async (cmd: string) => cmd === 'guardian_preview_assessment_disclosure' ? [
    { link_id: 'jo', recipient_name: 'Jo', disclosure_scope: 'outcome_only', will_share: true, locked: false },
  ] : null)
  const wrapper = render(1, 'enrolled')
  await flushPromises()
  expect(wrapper.text()).not.toContain('Read a resource?')
  await wrapper.get('[data-evidence="jo"]').setValue(true)
  await wrapper.get('[data-testid="confirm-audience"]').trigger('click')
  await flushPromises()
  expect(invoke).toHaveBeenCalledWith('guardian_lock_assessment_disclosure', expect.objectContaining({
    entries: [{ link_id: 'jo', disclosure_scope: 'outcome_and_evidence', share_breakdown: true }],
  }))
  expect(wrapper.text()).toContain('Read a resource?')
  wrapper.unmount()
})
