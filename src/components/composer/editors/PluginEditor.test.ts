import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import type { Element } from '@/types'
import PluginEditor from './PluginEditor.vue'

const invoke = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: { value: 'en' } }) }))

it('stages a coach recording in the draft until the instructor saves', async () => {
  const element = { id: 'lesson', plugin_cid: null, content_inline: null } as Element
  const plugin = { plugin_cid: 'workout', enabled: true, version: '0.1.0', manifest_json: '{"authoring":true}' }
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
    elementId: 'lesson', req: { plugin_cid: 'workout', plugin_version: '0.1.0', content_inline: config },
  })
  wrapper.unmount()
})

it('stores a plugin on the device only when the author picks it', async () => {
  invoke.mockReset()
  const element = { id: 'lesson', plugin_cid: null, content_inline: null } as Element
  const waiting = { plugin_cid: 'model', name: '3D Model Explorer', version: '0.1.0', size_bytes: 8_900_000 }
  const installed: unknown[] = []
  invoke.mockImplementation(async (cmd: string) => {
    if (cmd === 'plugin_list') return [...installed]
    if (cmd === 'plugin_list_available') return installed.length ? [] : [waiting]
    if (cmd === 'plugin_ensure_installed') {
      installed.push({ ...waiting, enabled: true, manifest_json: '{"authoring":true}' })
      return true
    }
    return element
  })
  const PluginHost = defineComponent({ template: '<div />' })
  const wrapper = mount(PluginEditor, {
    props: { element },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: { PluginHost, AppButton: { template: '<button><slot /></button>' }, AppBadge: true },
    },
  })
  await flushPromises()
  expect(invoke).not.toHaveBeenCalledWith('plugin_ensure_installed', expect.anything())
  expect(wrapper.get('option[value="model"]').text()).toBe('3D Model Explorer v0.1.0 · +8.9 MB')
  await wrapper.get('select').setValue('model')
  await flushPromises()
  expect(invoke).toHaveBeenCalledWith('plugin_ensure_installed', { pluginCid: 'model' })
  expect(wrapper.getComponent(PluginHost).attributes('mode')).toBe('author')
  expect(wrapper.get('option[value="model"]').text()).toBe('3D Model Explorer v0.1.0')
  wrapper.unmount()
})

it('shows a failed install of the lesson plugin with a retry', async () => {
  invoke.mockReset()
  const element = { id: 'lesson', plugin_cid: 'model', content_inline: null } as Element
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
