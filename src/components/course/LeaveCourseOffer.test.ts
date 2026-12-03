import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import LeaveCourseOffer from './LeaveCourseOffer.vue'
import type { LeaveOffer } from '@/composables/useCourseCompletion'

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }))
const offer = ref<LeaveOffer | null>(null)
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke: mocks.invoke }) }))
vi.mock('@/composables/useCourseCompletion', () => ({
  useCourseCompletion: () => ({ leaveOffer: offer, clearLeaveOffer: () => { offer.value = null } }),
}))

let plugins: { name: string }[]
let completed: string[]
const mounted: ReturnType<typeof mount>[] = []
const render = () => {
  const wrapper = mount(LeaveCourseOffer, { global: { mocks: { $t: (key: string) => key } } })
  mounted.push(wrapper)
  return wrapper
}
const dialogText = () => document.body.textContent ?? ''
const finish = () => { offer.value = { enrollmentId: 'enr-1', courseId: 'c1', courseTitle: 'Graphs' } }

beforeEach(() => {
  offer.value = null
  plugins = [{ name: 'Chart Maker' }]
  completed = ['enr-1']
  mocks.invoke.mockReset().mockImplementation(async (command: string) => {
    switch (command) {
      case 'list_enrollments': return completed.map(id => ({ id, course_id: 'c1', status: 'completed' }))
      case 'course_required_plugins': return plugins
      case 'leave_course': return { id: 'enr-1', status: 'dropped' }
      default: throw new Error(`Unexpected command: ${command}`)
    }
  })
})
afterEach(() => { mounted.splice(0).forEach(w => w.unmount()) })

it('offers to leave a finished course that uses plugins and leaves on confirm', async () => {
  render()
  finish(); await flushPromises()
  expect(dialogText()).toContain('Chart Maker')
  ;(document.body.querySelector('[data-testid="leave-course-confirm"]') as HTMLElement).click()
  await flushPromises()
  expect(mocks.invoke).toHaveBeenCalledWith('leave_course', { enrollmentId: 'enr-1' })
  expect(offer.value).toBeNull()
  expect(document.body.querySelector('[data-testid="leave-course-confirm"]')).toBeNull()
})

it('keeping the course leaves the enrolment alone', async () => {
  render()
  finish(); await flushPromises()
  ;(document.body.querySelector('[data-testid="leave-course-keep"]') as HTMLElement).click()
  await flushPromises()
  expect(mocks.invoke).not.toHaveBeenCalledWith('leave_course', expect.anything())
  expect(offer.value).toBeNull()
})

it.each([
  ['the course uses no plugins', () => { plugins = [] }],
  ['the enrolment did not end completed', () => { completed = [] }],
])('asks nothing when %s', async (_, setup) => {
  setup()
  render()
  finish(); await flushPromises()
  expect(document.body.querySelector('[data-testid="leave-course-confirm"]')).toBeNull()
  expect(offer.value).toBeNull()
})
