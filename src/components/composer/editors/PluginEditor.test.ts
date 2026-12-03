import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import type { Element } from '@/types'
import PluginEditor from './PluginEditor.vue'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }) }))

it('stages a coach recording in the draft until the instructor saves', async () => {
  const element = { id: 'lesson', plugin_id: null, content_inline: null } as Element
  const plugin = { plugin_cid: 'workout-cid', plugin_id: 'workout', enabled: true, version: '0.1.0', manifest_json: '{"authoring":true}' }
  invoke.mockImplementation(async (cmd: string) => cmd === 'plugin_list' ? [plugin] : cmd === 'plugin_list_available' ? [] : element)
  const PluginHost = defineComponent({ emits: ['author-config'], template: '<div />' })
  const wrapper = mount(PluginEditor, {
    props: { element },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: { PluginHost, AppButton: { template: '<button><slot /></button>' }, AppBadge: true },
    },
  })
  await flushPromises()
  await wrapper.get('select').setValue('workout')
  const editor = wrapper.getComponent(PluginHost)
  expect(editor.attributes('mode')).toBe('author')
  const config = JSON.stringify({ duration: 3000, frames: [], clip: {type:'video/webm', data:'example'} })
  editor.vm.$emit('author-config', config)
  expect(invoke).not.toHaveBeenCalledWith('update_element', expect.anything())
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(invoke).toHaveBeenCalledWith('update_element', {
    elementId: 'lesson', req: { plugin_id: 'workout', plugin_min_version: '0.1.0', content_inline: config },
  })
  wrapper.unmount()
})

const $t = (key: string, params?: Record<string, unknown>) =>
  params ? `${key} ${Object.values(params).join(' ')}` : key
const waitingPlugins = [
  { plugin_id: 'model', name: '3D Model Explorer', version: '0.1.0', size_bytes: 8_900_000 },
  { plugin_id: 'workout', name: 'Workout Assist', version: '0.2.0', size_bytes: 12_000_000 },
  { plugin_id: 'lab', name: 'Language Lab', version: '0.3.0', size_bytes: 450_000 },
]

function mountWithWaiting(element: Element) {
  const installed: { plugin_id: string }[] = []
  invoke.mockReset()
  invoke.mockImplementation(async (cmd: string, args?: { pluginId?: string }) => {
    if (cmd === 'plugin_list') return [...installed]
    if (cmd === 'plugin_list_available') {
      return waitingPlugins.filter(w => !installed.some(i => i.plugin_id === w.plugin_id))
    }
    if (cmd === 'plugin_ensure_installed') {
      const waiting = waitingPlugins.find(w => w.plugin_id === args?.pluginId)
      if (waiting) installed.push({ ...waiting, plugin_cid: `${waiting.plugin_id}-cid`, enabled: true, manifest_json: '{"authoring":true}' } as { plugin_id: string })
      return true
    }
    return element
  })
  const PluginHost = defineComponent({ template: '<div />' })
  const wrapper = mount(PluginEditor, {
    props: { element },
    global: {
      mocks: { $t },
      stubs: { PluginHost, AppButton: { template: '<button><slot /></button>' }, AppBadge: true },
    },
  })
  return { wrapper, PluginHost }
}

it('stores a picked plugin on the device only when the author saves the lesson', async () => {
  const element = { id: 'lesson', plugin_id: null, content_inline: null } as Element
  const { wrapper, PluginHost } = mountWithWaiting(element)
  await flushPromises()
  expect(wrapper.get('option[value="model"]').text()).toBe('3D Model Explorer v0.1.0 · +8.9 MB')
  await wrapper.get('select').setValue('model')
  await flushPromises()
  expect(invoke).not.toHaveBeenCalledWith('plugin_ensure_installed', expect.anything())
  expect(wrapper.get('[role="status"]').text()).toBe('instructor.editors.plugin.downloadsOnSave 3D Model Explorer 8.9 MB')
  expect(wrapper.findComponent(PluginHost).exists()).toBe(false)

  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(invoke).toHaveBeenCalledWith('plugin_ensure_installed', { pluginId: 'model', minVersion: '0.1.0' })
  expect(invoke).toHaveBeenCalledWith('update_element', {
    elementId: 'lesson', req: { plugin_id: 'model', plugin_min_version: '0.1.0', content_inline: '{}' },
  })
  expect(wrapper.getComponent(PluginHost).attributes('mode')).toBe('author')
  expect(wrapper.get('option[value="model"]').text()).toBe('3D Model Explorer v0.1.0')
  wrapper.unmount()
})

it('shows a failed install of the lesson plugin with a retry', async () => {
  invoke.mockReset()
  const element = { id: 'lesson', plugin_id: 'model', plugin_min_version: '0.1.0', content_inline: null } as Element
  let installs = 0
  invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'plugin_ensure_installed') {
      installs += 1
      if (installs === 1) throw 'No space left on device'
      return true
    }
    if (cmd === 'plugin_list' || cmd === 'plugin_list_available') return []
    return element
  })
  const wrapper = mount(PluginEditor, {
    props: { element },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: { PluginHost: true, AppButton: { template: '<button><slot /></button>' }, AppBadge: true },
    },
  })
  await flushPromises()
  expect(wrapper.text()).toContain('instructor.editors.plugin.installFailed')
  await wrapper.get('[data-testid="plugin-install-retry"]').trigger('click')
  await flushPromises()
  expect(installs).toBe(2)
  expect(wrapper.text()).not.toContain('instructor.editors.plugin.installFailed')
  wrapper.unmount()
})

it('shows a failed install on save with a retry that saves again', async () => {
  const element = { id: 'lesson', plugin_id: null, content_inline: null } as Element
  const { wrapper } = mountWithWaiting(element)
  const fallback = invoke.getMockImplementation()
  let failed = false
  invoke.mockImplementation(async (cmd: string, args?: { pluginId?: string }) => {
    if (cmd === 'plugin_ensure_installed' && !failed) {
      failed = true
      throw 'No space left on device'
    }
    return fallback?.(cmd, args)
  })
  await flushPromises()
  await wrapper.get('select').setValue('model')
  await flushPromises()
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('instructor.editors.plugin.installFailed')
  expect(invoke).not.toHaveBeenCalledWith('update_element', expect.anything())
  await wrapper.get('[data-testid="plugin-install-retry"]').trigger('click')
  await flushPromises()
  expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  expect(invoke).toHaveBeenCalledWith('update_element', {
    elementId: 'lesson', req: { plugin_id: 'model', plugin_min_version: '0.1.0', content_inline: '{}' },
  })
  wrapper.unmount()
})

it('installs nothing when the author tries three plugins and then cancels', async () => {
  const element = { id: 'lesson', plugin_id: null, content_inline: null } as Element
  const { wrapper } = mountWithWaiting(element)
  await flushPromises()
  for (const cid of ['model', 'workout', 'lab']) {
    await wrapper.get('select').setValue(cid)
    await flushPromises()
  }
  expect(wrapper.get('[role="status"]').text()).toBe('instructor.editors.plugin.downloadsOnSave Language Lab 450 kB')
  await wrapper.get('select').setValue('')
  await flushPromises()
  wrapper.unmount()
  expect(invoke).not.toHaveBeenCalledWith('plugin_ensure_installed', expect.anything())
  expect(invoke).not.toHaveBeenCalledWith('update_element', expect.anything())
})

it('installs a missing plugin when an existing lesson that uses it is opened', async () => {
  const element = { id: 'lesson', plugin_id: 'lab', plugin_min_version: '0.3.0', content_inline: '{}' } as Element
  const { wrapper } = mountWithWaiting(element)
  await flushPromises()
  expect(invoke).toHaveBeenCalledWith('plugin_ensure_installed', { pluginId: 'lab', minVersion: '0.3.0' })
  expect(wrapper.find('[role="status"]').exists()).toBe(false)
  wrapper.unmount()
})

it('offers each plugin once and names it by id with the version it was written for', async () => {
  invoke.mockReset()
  const element = { id: 'lesson', plugin_id: null, content_inline: null } as Element
  const versions = ['1.2.0', '1.10.0'].map(version => ({
    plugin_cid: `editor@${version}`, plugin_id: 'did:key:z#editor', name: 'Editor', version,
    enabled: true, manifest_json: '{"authoring":true}',
  }))
  invoke.mockImplementation(async (cmd: string) =>
    cmd === 'plugin_list' ? versions : cmd === 'plugin_list_available' ? [] : element)
  const PluginHost = defineComponent({ props: ['element'], emits: ['author-config'], template: '<div />' })
  const wrapper = mount(PluginEditor, {
    props: { element },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: { PluginHost, AppButton: { template: '<button><slot /></button>' }, AppBadge: true },
    },
  })
  await flushPromises()
  expect(wrapper.findAll('option').map(o => o.text())).toEqual(['instructor.editors.plugin.pickOption', 'Editor v1.10.0'])
  await wrapper.get('select').setValue('did:key:z#editor')
  expect(wrapper.getComponent(PluginHost).props('element')).toMatchObject({
    plugin_id: 'did:key:z#editor', plugin_min_version: '1.10.0',
  })
  wrapper.getComponent(PluginHost).vm.$emit('author-config', '{"a":1}')
  await wrapper.get('button').trigger('click')
  await flushPromises()
  expect(invoke).toHaveBeenCalledWith('update_element', {
    elementId: 'lesson', req: { plugin_id: 'did:key:z#editor', plugin_min_version: '1.10.0', content_inline: '{"a":1}' },
  })
  wrapper.unmount()
})
