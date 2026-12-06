import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import QuizEngine from './QuizEngine.vue'

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn().mockResolvedValue(null) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke }) }))

beforeEach(() => { invoke.mockClear() })

function render(points?: number) {
  return mount(QuizEngine, {
    props: { contentCid: null, elementId: 'quiz', contentInline: JSON.stringify({ questions: [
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

  it('grades a kept quiz draft identically to a hand-written quiz with no connection', async () => {
    // Exact JSON shape emitted by DraftKind::Quiz::apply.
    const keptQuiz = JSON.stringify({
      questions: [{
        id: 'q1',
        question: 'What does the denominator name?',
        options: ['Parts taken', 'Parts in the whole', 'The remainder'],
        correct_index: 1,
        points: 1,
        prompt: 'What does the denominator name?',
        type: 'single_choice',
        correct_indices: [1],
      }],
    })
    const wrapper = mount(QuizEngine, {
      props: { contentCid: null, elementId: 'kept-quiz', elementType: 'quiz', contentInline: keptQuiz },
      global: { mocks: { $t: (key: string) => key } },
    })
    await flushPromises()
    await wrapper.findAll('button').find(button => button.text().includes('Parts in the whole'))!.trigger('click')
    await wrapper.findAll('button').find(button => button.text().includes('courses.quiz.submit'))!.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('complete')?.[0]?.[0]).toMatchObject({ score: 1, earned_points: 1, total_points: 1, passed: true })
    expect(invoke).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('serves a kept hint ladder one step at a time with no connection', async () => {
    const quizWithHints = JSON.stringify({
      questions: [
        {
          id: 'q1',
          type: 'single_choice',
          prompt: 'What does the denominator name?',
          options: ['Parts taken', 'Parts in the whole'],
          correct_indices: [1],
          points: 1,
          hints: ['Think about the bottom number.', 'Picture equal slices of a pie.', 'It counts the slices in one whole.'],
        },
        {
          id: 'q2',
          type: 'single_choice',
          prompt: 'What does the numerator name?',
          options: ['Parts taken', 'Parts in the whole'],
          correct_indices: [0],
          points: 1,
        },
      ],
    })
    const wrapper = mount(QuizEngine, {
      props: { contentCid: null, elementId: 'quiz-hints', elementType: 'quiz', contentInline: quizWithHints },
      global: { mocks: { $t: (key: string) => key } },
    })
    await flushPromises()

    // No hints shown until the learner asks; zero backend calls.
    expect(wrapper.findAll('[data-quiz-hint]')).toHaveLength(0)
    const nextHint = () => wrapper.find('[data-quiz-hint-next]')
    expect(nextHint().exists()).toBe(true)
    expect(nextHint().text()).toContain('courses.quiz.showHint')

    // Step 1
    await nextHint().trigger('click')
    expect(wrapper.findAll('[data-quiz-hint]').map(el => el.text())).toEqual([expect.stringContaining('Think about the bottom number.')])
    expect(wrapper.text()).not.toContain('Picture equal slices of a pie.')

    // Step 2
    await nextHint().trigger('click')
    expect(wrapper.findAll('[data-quiz-hint]')).toHaveLength(2)
    expect(wrapper.text()).toContain('Picture equal slices of a pie.')
    expect(wrapper.text()).not.toContain('It counts the slices in one whole.')

    // Step 3 — final hint hides the button.
    await nextHint().trigger('click')
    expect(wrapper.findAll('[data-quiz-hint]')).toHaveLength(3)
    expect(wrapper.text()).toContain('It counts the slices in one whole.')
    expect(nextHint().exists()).toBe(false)

    // Question 2 has no hints.
    await wrapper.findAll('button').find(button => button.text().includes('common.actions.next'))!.trigger('click')
    expect(wrapper.findAll('[data-quiz-hint]')).toHaveLength(0)
    expect(nextHint().exists()).toBe(false)

    // Completely offline: no IPC calls made.
    expect(invoke).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('never shows hints during an assessment element', async () => {
    const assessment = JSON.stringify({
      questions: [{
        id: 'q1',
        type: 'single_choice',
        prompt: 'Check?',
        options: ['A', 'B'],
        correct_indices: [0],
        points: 1,
        hints: ['One', 'Two', 'Three'],
      }],
    })
    const wrapper = mount(QuizEngine, {
      props: { contentCid: null, elementId: 'exam', elementType: 'assessment', contentInline: assessment },
      global: { mocks: { $t: (key: string) => key } },
    })
    await flushPromises()
    expect(wrapper.find('[data-quiz-hint-next]').exists()).toBe(false)
    expect(wrapper.findAll('[data-quiz-hint]')).toHaveLength(0)
    wrapper.unmount()
  })
})
