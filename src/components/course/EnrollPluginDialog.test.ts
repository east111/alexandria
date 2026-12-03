import { afterEach, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import EnrollPluginDialog, { type RequiredPlugin } from './EnrollPluginDialog.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }) }))

const plugin = (name: string, size_bytes: number, installed = false): RequiredPlugin => ({
  plugin_id: name, min_version: '1.0.0', name, icon_path: null, scope: 'global', installed, size_bytes,
})

const mounted: ReturnType<typeof mount>[] = []
function render(plugins: RequiredPlugin[], metered: boolean) {
  const wrapper = mount(EnrollPluginDialog, {
    props: { open: true, plugins, installing: false, progress: {}, error: null, metered },
    global: { mocks: { $t: (key: string, named?: Record<string, unknown>) => (named?.count !== undefined ? `${key}:${named.count}` : key) } },
    attachTo: document.body,
  })
  mounted.push(wrapper)
  return wrapper
}
const body = () => document.body
const byTest = (id: string) => body().querySelector(`[data-testid="${id}"]`)

afterEach(() => { mounted.splice(0).forEach(w => w.unmount()) })

it('lists what each activity downloads, what is already here, and the total', () => {
  render([plugin('Workout Assist', 7_300_000), plugin('Code Editor: Python', 9_700_000), plugin('Multiple Choice Question', 0, true)], false)
  const text = body().textContent ?? ''
  expect(text).toContain('courses.enrollPlugins.bodyDownload:2')
  expect(text).toContain('7.3\u00a0MB')
  expect(text).toContain('9.7\u00a0MB')
  expect(text).toContain('courses.enrollPlugins.status.onDevice')
  expect(byTest('enroll-download-total')?.textContent).toBe('17.0\u00a0MB')
  expect(byTest('enroll-download')?.textContent).toContain('courses.enrollPlugins.enrollAndDownload')
  expect(byTest('enroll-wifi-note')).toBeNull()
})

it('on mobile data waits for Wi-Fi only above 20\u00a0MB', async () => {
  render([plugin('Code Editors', 25_100_000), plugin('Workout Assist', 7_300_000)], true)
  expect(byTest('enroll-wifi-note')?.textContent).toContain('courses.enrollPlugins.meteredNote')
  expect(byTest('enroll-download')).toBeNull()
  mounted.splice(0).forEach(w => w.unmount())

  render([plugin('Code Editors', 12_000_000), plugin('Workout Assist', 7_300_000)], true)
  expect(byTest('enroll-wifi-note')).toBeNull()
  expect(byTest('enroll-download')).not.toBeNull()
})

it('defers the download or downloads now, as the learner picks', async () => {
  const wrapper = render([plugin('Code Editors', 25_100_000)], true)
  ;(byTest('enroll-on-wifi') as HTMLElement).click()
  ;(byTest('enroll-download-now') as HTMLElement).click()
  await wrapper.vm.$nextTick()
  expect(wrapper.emitted('defer')).toHaveLength(1)
  expect(wrapper.emitted('continue')).toHaveLength(1)
})
