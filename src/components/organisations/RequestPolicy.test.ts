import { describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import RequestPolicy from './RequestPolicy.vue'
import type { IssuancePolicy } from '@/types'

vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    t: (key: string, params?: Record<string, unknown>) => (params && 'percent' in params ? `${key}:${String(params.percent)}` : key),
  }),
}))

const device = { camera: null, support: null }
const passMark = (policy: IssuancePolicy) =>
  mount(RequestPolicy, { props: { policy, org: 'Acme', device } }).find('[data-testid=requirement-passMark]').text()

describe('request policy card', () => {
  it('shows the pass mark the request sets', () => {
    expect(passMark({ pass_mark: 0.85 })).toBe('organisations.requests.assessment.policy.passMark:85')
  })

  it('shows 70% when the request sets none', () => {
    expect(passMark({})).toBe('organisations.requests.assessment.policy.passMark:70')
    expect(passMark({ min_trust_profile: 'camera', pass_mark: null })).toBe('organisations.requests.assessment.policy.passMark:70')
  })
})
