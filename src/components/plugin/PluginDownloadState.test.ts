import { expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import PluginDownloadState, { type DownloadView } from './PluginDownloadState.vue'

const t = (key: string, named?: Record<string, unknown>) => (named ? `${key} ${JSON.stringify(named)}` : key)
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t, locale: { value: 'en' } }) }))

const render = (props: { state: DownloadView; done?: number; needed?: number }) =>
  mount(PluginDownloadState, { props: { name: 'Workout Assist', bytes: 7_300_000, ...props }, global: { mocks: { $t: t } } })

it('shows download progress in the total size unit', () => {
  const wrapper = render({ state: 'downloading', done: 4_100_000 })
  expect(wrapper.text()).toContain('plugins.host.download.downloadingTitle {"name":"Workout Assist"}')
  expect(wrapper.text()).toContain('plugins.host.download.progress {"done":"4.1","total":"7.3\u00a0MB"}')
  expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('56')
})

it('waits for Wi-Fi with Download now', async () => {
  const wrapper = render({ state: 'wifi' })
  expect(wrapper.text()).toContain('plugins.host.download.wifiTitle')
  expect(wrapper.text()).toContain('"size":"7.3\u00a0MB"')
  await wrapper.get('[data-testid="plugin-download-now"]').trigger('click')
  expect(wrapper.emitted('download-now')).toHaveLength(1)
})

it('needs a connection, with nothing to press', () => {
  const wrapper = render({ state: 'offline' })
  expect(wrapper.text()).toContain('plugins.host.download.offlineTitle')
  expect(wrapper.text()).toContain('plugins.host.download.offlineBody {"size":"7.3\u00a0MB"}')
  expect(wrapper.find('button').exists()).toBe(false)
})

it('says exactly how much more space it needs, with Try again', async () => {
  const wrapper = render({ state: 'space', needed: 3_100_000 })
  expect(wrapper.text()).toContain('"needed":"3.1\u00a0MB"')
  await wrapper.get('[data-testid="plugin-download-retry"]').trigger('click')
  expect(wrapper.emitted('retry')).toHaveLength(1)
})
