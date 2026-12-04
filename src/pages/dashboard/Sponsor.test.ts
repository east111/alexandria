import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import Sponsor from './Sponsor.vue'
import type { IssuancePolicy, Organization, RoleAssessment } from '@/types'

const mocks = vi.hoisted(() => ({ createRoleAssessment: vi.fn() }))

const org = { id: 'org-1', name: 'Acme', owner_address: 'stake_owner' } as Organization
const roleAssessments = ref<RoleAssessment[]>([])

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({ stakeAddress: ref('stake_owner') }) }))
vi.mock('@/composables/useSponsor', () => ({
  useSponsor: () => ({
    organizations: ref([org]),
    roleAssessments,
    error: ref(null),
    listOrganizations: vi.fn(),
    listRoleAssessments: vi.fn(),
    createOrganization: vi.fn(),
    createRoleAssessment: mocks.createRoleAssessment,
    setRoleAssessmentStatus: vi.fn(),
    listRoleAttempts: vi.fn().mockResolvedValue([]),
    listRoleSessionReviews: vi.fn().mockResolvedValue([]),
    issueRoleCredential: vi.fn(),
  }),
}))

// The modal renders its slot in place, and the integrity choice is left at no minimums.
const AppModal = defineComponent({
  props: { open: Boolean, title: String },
  setup: (props, { slots }) => () => (props.open ? h('div', { 'data-testid': 'modal' }, slots.default?.()) : null),
})
const RoleIntegrityPolicy = defineComponent({ setup: () => () => null })

function role(issuance_policy: IssuancePolicy | null): RoleAssessment {
  return {
    id: `role-${roleAssessments.value.length}`, org_id: org.id, role_title: 'SRE L4', job_description: null,
    course_id: null, skill_ids: [], issuance_policy, required_assurance_level: null, status: 'draft',
    created_at: '2026-12-04T00:00:00Z', updated_at: '2026-12-04T00:00:00Z',
  } as RoleAssessment
}

async function rolesTab(): Promise<VueWrapper> {
  const wrapper = mount(Sponsor, {
    global: { mocks: { $t: (key: string, params?: Record<string, unknown>) => (params ? `${key}:${String(params.value)}` : key) }, stubs: { AppModal, RoleIntegrityPolicy } },
  })
  await flushPromises()
  const tabs = wrapper.findComponent({ name: 'AppTabs' })
  tabs.vm.$emit('update:modelValue', 'roles')
  await flushPromises()
  return wrapper
}

/** The issuance policy the form saved with its one create call. */
function savedPolicy(): unknown {
  expect(mocks.createRoleAssessment).toHaveBeenCalledTimes(1)
  return mocks.createRoleAssessment.mock.calls[0]?.[0]?.issuance_policy
}

const button = (wrapper: VueWrapper, label: string) => wrapper.findAll('button').find((b) => b.text() === label)!

async function fill(passMark: string): Promise<VueWrapper> {
  const wrapper = await rolesTab()
  await button(wrapper, 'dashboard.sponsor.roles.new').trigger('click')
  // The modal's first field is the role title.
  await wrapper.find('[data-testid=modal] input').setValue('SRE L4')
  const passMarkInput = wrapper.find('input[placeholder="dashboard.sponsor.roleModal.passMarkPlaceholder"]')
  await passMarkInput.setValue(passMark)
  return wrapper
}

describe('sponsor role form pass mark', () => {
  beforeEach(() => {
    mocks.createRoleAssessment.mockReset().mockResolvedValue(role(null))
    roleAssessments.value = []
  })

  it('saves 85% as 0.85', async () => {
    const wrapper = await fill('85')
    await button(wrapper, 'dashboard.sponsor.actions.create').trigger('click')
    await flushPromises()
    expect(savedPolicy()).toEqual({ pass_mark: 0.85 })
  })

  it('saves an empty field as no pass mark', async () => {
    const wrapper = await fill('')
    expect(wrapper.text()).toContain('dashboard.sponsor.roleModal.passMarkHint')
    await button(wrapper, 'dashboard.sponsor.actions.create').trigger('click')
    await flushPromises()
    expect(savedPolicy()).toBeNull()
  })

  it('refuses 101%: the range error replaces the hint and Create stays disabled', async () => {
    const wrapper = await fill('101')
    expect(wrapper.text()).toContain('dashboard.sponsor.roleModal.passMarkRange')
    expect(wrapper.text()).not.toContain('dashboard.sponsor.roleModal.passMarkHint')
    const create = button(wrapper, 'dashboard.sponsor.actions.create')
    expect(create.attributes('disabled')).toBeDefined()
    await create.trigger('click')
    expect(mocks.createRoleAssessment).not.toHaveBeenCalled()
  })

  it('lists each role with its pass mark, 70% when unset', async () => {
    roleAssessments.value = [role({ pass_mark: 0.85 }), role(null)]
    const wrapper = await rolesTab()
    expect(wrapper.findAll('[data-testid=role-pass-mark]').map((s) => s.text())).toEqual([
      'dashboard.sponsor.roles.passMark:85',
      'dashboard.sponsor.roles.passMark:70',
    ])
  })
})
