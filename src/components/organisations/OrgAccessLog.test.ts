import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import OrgAccess from './OrgAccess.vue'

// The access log turns each kind of entry into its own sentence. The
// translation stub prints the key and its parameters, so a test can see
// which sentence was chosen and what went into it.
const mocks = vi.hoisted(() => ({ invoke: vi.fn() }))
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke: mocks.invoke }) }))
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key}${JSON.stringify(params)}` : key),
    locale: { value: 'en' },
  }),
}))

const entry = (over: Record<string, unknown>) => ({
  directory: 'Alexandria Cloud', institution: 'Riverside College', kind: 'console_view', role: null,
  moduleId: null, granularity: 'named', at: '2026-12-01T10:00:00Z', ...over,
})

function arm(accesses: unknown[]) {
  mocks.invoke.mockImplementation(async (command: string) => {
    switch (command) {
      case 'org_grants': return { grants: [], problems: [] }
      case 'fetch_visibility': return { items: [], problems: [] }
      case 'fetch_access_log': return { items: accesses, problems: [] }
      case 'record_access_log': return []
      default: throw new Error(command)
    }
  })
}

beforeEach(() => { mocks.invoke.mockReset() })

describe('OrgAccess recent access', () => {
  it('gives each kind of entry its own sentence and never shows a raw role', async () => {
    arm([
      entry({ kind: 'forwarded' }),
      entry({ kind: 'record_store_read' }),
      entry({ kind: 'console_view', role: 'instructor', moduleId: 'm-1' }),
      entry({ kind: 'console_view', role: 'administrator' }),
      entry({ kind: 'console_view', role: 'record_store' }),
      entry({ kind: 'console_view', granularity: 'aggregate' }),
    ])
    const wrapper = mount(OrgAccess, {
      props: { cloudUrl: 'http://127.0.0.1:8787' },
      global: { mocks: { $t: (key: string) => key }, stubs: { teleport: true } },
    })
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('organisations.access.views.heading')
    expect(text).toContain('organisations.access.views.forwarded{"organisation":"Riverside College"}')
    expect(text).toContain('organisations.access.views.recordStore{"organisation":"Riverside College"}')
    expect(text).toContain('"who":"organisations.access.views.roles.instructor"')
    expect(text).toContain('"who":"organisations.access.views.roles.administrator"')
    expect(text).toContain('"who":"organisations.access.views.roles.someone"')
    expect(text).toContain('organisations.access.views.aggregate{"where":"Riverside College"}')
    expect(text).not.toMatch(/"who":"(instructor|administrator|record_store)"/)
    expect(text).not.toContain('record_store_read')
  })
})
