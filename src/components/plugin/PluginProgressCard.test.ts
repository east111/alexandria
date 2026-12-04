import { mount } from '@vue/test-utils'
import { expect, it } from 'vitest'
import PluginProgressCard from './PluginProgressCard.vue'

const bar = (props: Record<string, unknown>) =>
  mount(PluginProgressCard, { props: { title: 'Getting ready', ...props } }).get('[role="progressbar"]')

it('fills a single bar to the fraction it is given', () => {
  const progress = bar({ fraction: 0.56 })
  expect(progress.attributes('aria-valuenow')).toBe('56')
  expect(progress.find('.bg-primary').attributes('style')).toContain('width: 56%')
})

it('splits the bar into steps, with the running one sweeping', () => {
  const progress = bar({ step: 2, steps: 4 })
  expect(progress.findAll('.pp-seg').map((s) => s.attributes('data-state'))).toEqual([
    'done',
    'done',
    'active',
    'pending',
  ])
  expect(progress.findAll('[data-progress]')).toHaveLength(1)
  expect(progress.attributes('aria-valuenow')).toBe('3')
})

it('sweeps one bar when it knows nothing about how far it is', () => {
  const progress = bar({})
  expect(progress.findAll('.pp-seg')).toHaveLength(1)
  expect(progress.find('[data-progress]').exists()).toBe(true)
  expect(progress.attributes('aria-valuenow')).toBeUndefined()
})
