import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import RecordDestinations from './RecordDestinations.vue'
import type { DestinationPreview, DestinationRequest, RecordAccessEntry, RecordDestination } from '@/types'

const mocks = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke: mocks.invoke }) }))
// The stub prints a key with its parameters, so a test sees whose name went in.
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key}${JSON.stringify(params)}` : key),
    locale: { value: 'en' },
  }),
}))
const supervision = vi.hoisted(() => ({
  supervised: false, several: false, name: 'Priya' as string | null,
  cancel: vi.fn(), dismiss: vi.fn(), refreshMine: vi.fn(),
}))
const mine = ref<unknown[]>([])
vi.mock('@/composables/useGuardianApprovals', async () => {
  const { computed } = await import('vue')
  return {
    useGuardianApprovals: () => ({ mine, cancel: supervision.cancel, dismiss: supervision.dismiss, refreshMine: supervision.refreshMine }),
    useSupervision: () => ({
      supervised: computed(() => supervision.supervised),
      severalGuardians: computed(() => supervision.several),
      guardianName: computed(() => supervision.name),
    }),
  }
})

const STORE = 'https://lrs.example.org/xapi/'

const preview: DestinationPreview = {
  endpoint: STORE,
  location: 'remote',
  needs_confirmation: false,
  pairwise_actor: 'z6MkMadeForThisStore',
  real_did_actor: 'z6MkLearner',
  courses: [{ id: 'c-safety', title: 'Warehouse safety' }],
}

function destination(over: Partial<RecordDestination> = {}): RecordDestination {
  return {
    id: 'd-1', endpoint: STORE, location: 'remote', username: 'learner-key', identifier: 'pairwise',
    actor_name: 'z6MkMadeForThisStore', scope: { course_ids: ['c-safety'], include_interactions: false },
    xapi_version: '2.0.0', created_at: '2026-11-20T09:00:00.000Z', allowed_by: null,
    status: { queued: 0, failed: 0, sent: 4, last_error: null, next_attempt_at: null, last_sent_at: '2026-11-20T09:01:00.000Z' },
    ...over,
  }
}

const sent: RecordAccessEntry = {
  seq: 1, at: '2026-11-20T09:01:00.000Z', recipient_id: 'd-1', recipient_kind: 'destination', recipient_name: STORE,
  action: 'send', scope: { course_ids: ['c-safety'], include_interactions: false }, record_count: 4,
  identifier: 'z6MkMadeForThisStore', accepted: true, detail: null,
}

function request(over: Partial<DestinationRequest> = {}): DestinationRequest {
  return {
    id: 'r-1', endpoint: STORE, location: 'remote', course_titles: ['Warehouse safety'], include_interactions: false,
    actor_name: 'z6MkMadeForThisStore', status: 'pending', decided_by_name: null, requested_at: '2026-12-04T10:12:00.000Z',
    decided_at: null, last_error: null, voided: null, void_error: null, never_added: false, ...over,
  }
}

let listed: RecordDestination[] = []
let requests: DestinationRequest[] = []

function arm() {
  mocks.invoke.mockImplementation(async (command: string) => {
    switch (command) {
      case 'record_destinations': return listed
      case 'record_destination_requests': return requests
      case 'record_destination_preview': return preview
      case 'record_destination_add':
        if (supervision.supervised) { requests = [request()]; return { outcome: 'asked', request: requests[0] } }
        listed = [destination()]; return { outcome: 'added', destination: listed[0] }
      case 'record_destination_remove': listed = []; return { voided: 4, void_error: null }
      case 'record_destination_request_drop': requests = []; return true
      case 'record_destinations_send_now': return null
      case 'record_access_log': return [sent]
      default: throw new Error(command)
    }
  })
}

const mountPanel = (showLog = false) =>
  mount(RecordDestinations, {
    props: { showLog },
    global: { mocks: { $t: (key: string) => key }, stubs: { teleport: true } },
  })

const commands = () => mocks.invoke.mock.calls.map((c) => c[0] as string)

async function fillAndContinue(wrapper: ReturnType<typeof mountPanel>) {
  await wrapper.get('[data-testid=record-destination-add]').trigger('click')
  const inputs = wrapper.get('[data-testid=record-destination-form]').findAll('input')
  await inputs[0]!.setValue(STORE)
  await inputs[1]!.setValue('learner-key')
  await inputs[2]!.setValue('issued-secret')
  await wrapper.get('[data-testid=record-destination-form]').trigger('submit')
  await flushPromises()
}

beforeEach(() => {
  mocks.invoke.mockReset()
  listed = []
  requests = []
  mine.value = []
  Object.assign(supervision, { supervised: false, several: false, name: 'Priya' })
  supervision.cancel.mockReset(); supervision.dismiss.mockReset()
  arm()
})

describe('RecordDestinations', () => {
  it('shows the consent screen before anything is approved, and adds the store only on approval', async () => {
    const wrapper = mountPanel(); await flushPromises()
    await wrapper.get('[data-testid=record-destination-add]').trigger('click')
    const inputs = wrapper.get('[data-testid=record-destination-form]').findAll('input')
    await inputs[0]!.setValue(STORE)
    await inputs[1]!.setValue('learner-key')
    await inputs[2]!.setValue('issued-secret')
    await wrapper.get('[data-testid=record-destination-form]').trigger('submit')
    await flushPromises()

    expect(wrapper.find('[data-testid=record-consent]').exists()).toBe(true)
    expect(commands()).not.toContain('record_destination_add')
    expect(mocks.invoke).toHaveBeenCalledWith('record_destination_preview', { address: STORE, username: 'learner-key' })

    await wrapper.get('[data-testid=consent-course-c-safety]').setValue(true)
    await wrapper.get('[data-testid=consent-approve]').trigger('click')
    await flushPromises()

    expect(mocks.invoke).toHaveBeenCalledWith('record_destination_add', {
      request: {
        address: STORE, username: 'learner-key', secret: 'issued-secret',
        course_ids: ['c-safety'], include_interactions: false, identifier: 'pairwise', confirm_private: false,
      },
    })
    expect(wrapper.findAll('[data-testid=record-destination]')).toHaveLength(1)
    expect(wrapper.find('[data-testid=record-consent]').exists()).toBe(false)
  })

  it('on a supervised profile, asks the guardian by name and shows the store waiting for them', async () => {
    supervision.supervised = true
    const wrapper = mountPanel(); await flushPromises()
    await fillAndContinue(wrapper)
    expect(wrapper.get('[data-testid=consent-nothing-yet]').text()).toBe('organisations.records.consent.nothingYetSupervised{"guardian":"Priya"}')
    expect(wrapper.get('[data-testid=consent-approve]').text()).toBe('organisations.records.consent.ask{"guardian":"Priya"}')
    expect(wrapper.get('[data-testid=consent-ask-note]').text()).toContain('organisations.records.consent.askNote')
    await wrapper.get('[data-testid=consent-course-c-safety]').setValue(true)
    await wrapper.get('[data-testid=consent-approve]').trigger('click')
    await flushPromises()

    expect(wrapper.find('[data-testid=record-consent]').exists()).toBe(false)
    const waiting = wrapper.get('[data-testid=record-destination-request-pending]')
    expect(waiting.text()).toContain('organisations.records.guardian.waiting{"guardian":"Priya"}')
    expect(waiting.text()).toContain('organisations.records.guardian.waitingNote')
    expect(wrapper.findAll('[data-testid=record-destination]')).toHaveLength(0)
    await waiting.get('[data-testid=record-destination-request-cancel]').trigger('click')
    expect(supervision.cancel).toHaveBeenCalledWith('r-1')
  })

  it('with several guardians, asks all of them', async () => {
    Object.assign(supervision, { supervised: true, several: true, name: null })
    const wrapper = mountPanel(); await flushPromises()
    await fillAndContinue(wrapper)
    expect(wrapper.get('[data-testid=consent-approve]').text()).toBe('organisations.records.consent.askSeveral')
    expect(wrapper.get('[data-testid=consent-nothing-yet]').text()).toBe('organisations.records.consent.nothingYetSeveral')
  })

  it('tells a supervised learner with no guardian to link one', async () => {
    supervision.supervised = true
    const wrapper = mountPanel(); await flushPromises()
    await fillAndContinue(wrapper)
    await wrapper.get('[data-testid=consent-course-c-safety]').setValue(true)
    mocks.invoke.mockRejectedValueOnce('no_guardian: link a guardian first; they answer requests on their own device')
    await wrapper.get('[data-testid=consent-approve]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('organisations.records.guardian.noGuardian')
    expect(wrapper.text()).not.toContain('no_guardian:')
  })

  it('shows an allowed, a not allowed and a withdrawn store, each with who answered', async () => {
    supervision.supervised = true
    listed = [destination({ allowed_by: 'Sam' })]
    requests = [
      request({ id: 'r-adding', status: 'approved', decided_by_name: 'Priya', last_error: 'the store did not answer' }),
      request({ id: 'r-no', status: 'declined', decided_by_name: 'Priya' }),
      request({ id: 'r-gone', status: 'withdrawn', decided_by_name: 'Sam', voided: 42 }),
    ]
    const wrapper = mountPanel(); await flushPromises()
    expect(wrapper.get('[data-testid=record-destination-allowed-by]').text()).toBe('organisations.records.guardian.allowed{"guardian":"Sam"}')
    const adding = wrapper.get('[data-testid=record-destination-request-approved]').text()
    expect(adding).toContain('organisations.records.guardian.allowed{"guardian":"Priya"}')
    expect(adding).toContain('organisations.records.guardian.addFailed')
    const declined = wrapper.get('[data-testid=record-destination-request-declined]')
    expect(declined.text()).toContain('organisations.records.guardian.declinedNote{"guardian":"Priya"}')
    const withdrawn = wrapper.get('[data-testid=record-destination-request-withdrawn]')
    expect(withdrawn.text()).toContain('organisations.records.guardian.withdrawn{"guardian":"Sam"}')
    expect(withdrawn.text()).toContain('organisations.records.guardian.withdrawnNote{"guardian":"Sam","count":42}')
    expect(wrapper.text()).not.toContain('Ask again')
    await declined.get('[data-testid=record-destination-request-dismiss]').trigger('click')
    expect(supervision.dismiss).toHaveBeenCalledWith('r-no')
  })

  it('lets the learner drop an allowed store that cannot be added, and says when nothing reached a withdrawn one', async () => {
    supervision.supervised = true
    requests = [
      request({ id: 'r-adding', status: 'approved', decided_by_name: 'Priya', last_error: 'a different network' }),
      request({ id: 'r-early', status: 'withdrawn', decided_by_name: 'Sam', never_added: true }),
    ]
    const wrapper = mountPanel(); await flushPromises()
    expect(wrapper.get('[data-testid=record-destination-request-withdrawn]').text())
      .toContain('organisations.records.guardian.withdrawnBeforeAdded{"guardian":"Sam"}')
    await wrapper.get('[data-testid=record-destination-request-drop]').trigger('click')
    await flushPromises()
    expect(mocks.invoke).toHaveBeenCalledWith('record_destination_request_drop', { id: 'r-adding' })
    expect(wrapper.find('[data-testid=record-destination-request-approved]').exists()).toBe(false)
  })

  it('refreshes when a guardian answers', async () => {
    supervision.supervised = true
    requests = [request()]
    const wrapper = mountPanel(); await flushPromises()
    expect(wrapper.find('[data-testid=record-destination-request-pending]').exists()).toBe(true)
    requests = [request({ status: 'declined', decided_by_name: 'Priya' })]
    mine.value = [{ id: 'r-1' }]
    await flushPromises()
    expect(wrapper.find('[data-testid=record-destination-request-declined]').exists()).toBe(true)
  })

  it('makes a refused send visible with its reason and when it will be retried', async () => {
    listed = [destination({
      status: { queued: 0, failed: 4, sent: 0, last_error: 'refused: the store answered HTTP 401', next_attempt_at: '2026-11-20T09:01:30.000Z', last_sent_at: null },
    })]
    const wrapper = mountPanel(); await flushPromises()
    const status = wrapper.get('[data-testid=record-destination-status]').text()
    expect(status).toContain('organisations.records.status.failed')
    expect(status).toContain('organisations.records.status.error')
    expect(status).toContain('organisations.records.status.retry')
  })

  it('removes a store only after the learner confirms, and says what removal did', async () => {
    listed = [destination()]
    const wrapper = mountPanel(); await flushPromises()
    await wrapper.findAll('button').find((b) => b.text() === 'organisations.records.remove')!.trigger('click')
    expect(commands()).not.toContain('record_destination_remove')
    expect(wrapper.text()).toContain('organisations.records.removeMessage')
    const removeButtons = wrapper.findAll('button').filter((b) => b.text() === 'organisations.records.remove')
    const confirm = removeButtons[removeButtons.length - 1]!
    await confirm.trigger('click')
    await flushPromises()
    expect(mocks.invoke).toHaveBeenCalledWith('record_destination_remove', { id: 'd-1' })
    expect(wrapper.text()).toContain('organisations.records.removed')
    expect(wrapper.findAll('[data-testid=record-destination]')).toHaveLength(0)
  })

  it('lists what this device sent when asked to show the log', async () => {
    const wrapper = mountPanel(true); await flushPromises()
    expect(wrapper.findAll('[data-testid=record-send-entry]')).toHaveLength(1)
  })
})
