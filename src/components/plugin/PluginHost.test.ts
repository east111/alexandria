import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CREDENTIALS_CHANGED } from '@/composables/credentialEvents'
import type { Element, PluginManifest } from '@/types'
import PluginHost from './PluginHost.vue'

const invoke = vi.hoisted(() => vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>())
vi.mock('@/composables/useLocalApi', () => ({ useLocalApi: () => ({ invoke }) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }))
vi.mock('@tauri-apps/plugin-fs', () => ({ readFile: vi.fn() }))

const { PluginIframe, resolveSubmit, resolveCapabilityRequest } = vi.hoisted(() => {
  const resolveSubmit = vi.fn()
  const resolveCapabilityRequest = vi.fn()
  // A stand-in frame: the host drives it through the exposed port methods.
  const PluginIframe = {
    name: 'PluginIframe',
    emits: ['ready', 'request-capability', 'persist-state', 'emit-event', 'submit', 'complete', 'pick-files', 'error'],
    setup(_: unknown, { expose }: { expose: (api: Record<string, unknown>) => void }) {
      expose({ resolveSubmit, sendSubmitAck: vi.fn(), resolveCapabilityRequest, resolveEvent: vi.fn(), resolvePickFiles: vi.fn(), sendCapabilityGranted: vi.fn(), sendCapabilityRevoked: vi.fn() })
      return () => null
    },
  }
  return { PluginIframe, resolveSubmit, resolveCapabilityRequest }
})
vi.mock('./PluginIframe.vue', () => ({ default: PluginIframe }))

const manifest = { name: 'Code runner', kinds: ['graded'], grader: 'grader.wasm', capabilities: [], entry: 'index.html', author_did: 'did:key:z' } as unknown as PluginManifest
const element = { id: 'el-1', plugin_id: 'did:key:z#runner', plugin_min_version: '1.2.0', content_inline: '{}' } as unknown as Element
/** The installed version `plugin_resolve` picks for the lesson. */
const resolved = { plugin_cid: 'cid-1-9', plugin_id: 'did:key:z#runner', version: '1.9.0', enabled: true }

function backend(grade: () => Promise<unknown>) {
  invoke.mockImplementation(async (command) => {
    if (command === 'plugin_resolve') return resolved
    if (command === 'plugin_get_manifest') return manifest
    if (command === 'plugin_list_permissions') return []
    if (command === 'plugin_load_element_state') return null
    if (command === 'plugin_submit_and_grade') return grade()
    return undefined
  })
}

const announced = vi.fn()
beforeEach(() => { invoke.mockReset(); resolveSubmit.mockReset(); resolveCapabilityRequest.mockReset(); window.addEventListener(CREDENTIALS_CHANGED, announced) })
afterEach(() => { window.removeEventListener(CREDENTIALS_CHANGED, announced); announced.mockReset() })

it.each([
  ['a graded submission announces credential changes', () => Promise.resolve({ version: '1', score: 0.9, details: null }), 1],
  ['a failed grade stays silent', () => Promise.reject(new Error('grader trapped')), 0],
])('%s', async (_, grade, times) => {
  backend(grade)
  const wrapper = mount(PluginHost, { props: { element, enrollmentId: 'enr-1' }, global: { mocks: { $t: (key: string) => key } } })
  await flushPromises()
  wrapper.getComponent(PluginIframe).vm.$emit('submit', 7, { answer: 1 }, null)
  await flushPromises()
  expect(invoke).toHaveBeenCalledWith('plugin_submit_and_grade', expect.objectContaining({ elementId: 'el-1', enrollmentId: 'enr-1' }))
  expect(resolveSubmit).toHaveBeenCalledTimes(1)
  expect(announced).toHaveBeenCalledTimes(times)
  wrapper.unmount()
})

it('in a hosted attempt hands the submission to the page and grades, stores and announces nothing', async () => {
  backend(() => Promise.resolve({ version: '1', score: 1, details: null }))
  const wrapper = mount(PluginHost, { props: { element, hosted: true }, global: { mocks: { $t: (key: string) => key } } })
  await flushPromises()
  const frame = wrapper.getComponent(PluginIframe)
  frame.vm.$emit('persist-state', { source: 'console.log(1)' })
  frame.vm.$emit('submit', 3, { source: 'console.log(2)' }, null)
  await flushPromises()
  expect(wrapper.emitted('submission')).toEqual([[{ source: 'console.log(2)' }]])
  const commands = invoke.mock.calls.map(([command]) => command)
  expect(commands).not.toContain('plugin_submit_and_grade')
  expect(commands).not.toContain('plugin_load_element_state')
  expect(commands).not.toContain('plugin_save_element_state')
  expect(announced).not.toHaveBeenCalled()
  wrapper.unmount()
})

it('shows a failed install with a retry that installs again', async () => {
  let installs = 0
  invoke.mockImplementation(async command => {
    if (command === 'plugin_ensure_installed') {
      installs += 1
      if (installs === 1) throw new Error('No space left on device')
      return true
    }
    if (command === 'plugin_list_permissions') return []
    if (command === 'plugin_resolve') return resolved
    if (command === 'plugin_get_manifest') return manifest
    return null
  })
  const wrapper = mount(PluginHost, { props: { element }, global: { mocks: { $t: (key: string) => key } } })
  await flushPromises()
  expect(wrapper.text()).toContain('plugins.host.installFailed')
  expect(wrapper.findComponent(PluginIframe).exists()).toBe(false)
  expect(invoke).not.toHaveBeenCalledWith('plugin_get_manifest', expect.anything())
  await wrapper.get('[data-testid="plugin-install-retry"]').trigger('click')
  await flushPromises()
  expect(installs).toBe(2)
  expect(wrapper.text()).not.toContain('plugins.host.installFailed')
  expect(wrapper.findComponent(PluginIframe).exists()).toBe(true)
  wrapper.unmount()
})

it('routes public configuration only to the visual authoring editor', async () => {
  backend(async () => null)
  const configuration = { preset: 'arm-raise' }
  invoke.mockImplementation(async command => {
    if (command === 'plugin_get_manifest') return { ...manifest, authoring: true, kinds: ['interactive'], grader: null }
    if (command === 'plugin_list_permissions') return []
    if (command === 'plugin_resolve') return resolved
    return null
  })
  for (const mode of ['learn', 'author'] as const) {
    const wrapper = mount(PluginHost, { props: { element, mode }, global: { mocks: { $t: (key: string) => key } } })
    await flushPromises()
    wrapper.findComponent(PluginIframe).vm.$emit('emit-event', 3, 'author_config', configuration)
    expect(wrapper.emitted('author-config')).toEqual(mode === 'author' ? [[JSON.stringify(configuration)]] : undefined)
    wrapper.unmount()
  }
})

it('keeps answers out of an authored configuration, which is published as is', async () => {
  invoke.mockImplementation(async command => {
    if (command === 'plugin_get_manifest') return { ...manifest, authoring: true, kinds: ['graded', 'interactive'] }
    if (command === 'plugin_list_permissions') return []
    if (command === 'plugin_resolve') return resolved
    return null
  })
  const wrapper = mount(PluginHost, { props: { element, mode: 'author' }, global: { mocks: { $t: (key: string) => key } } })
  await flushPromises()
  const frame = wrapper.findComponent(PluginIframe)
  frame.vm.$emit('emit-event', 3, 'author_config', { target: 'x', grader_private: { answer: 'x' } })
  frame.vm.$emit('emit-event', 4, 'author_config', { target: 'x' })
  expect(wrapper.emitted('author-config')).toEqual([[JSON.stringify({ target: 'x' })]])
  wrapper.unmount()
})

it('grades an authored activity from a published course against its published configuration', async () => {
  const published = JSON.stringify({ target: '2sin(x)', x_min: -5, x_max: 5 })
  invoke.mockImplementation(async (command, args) => {
    if (command === 'plugin_get_manifest') return { ...manifest, authoring: true, kinds: ['graded', 'interactive'] }
    if (command === 'plugin_list_permissions') return []
    if (command === 'plugin_resolve') return resolved
    if (command === 'content_resolve_text') return args?.identifier === 'a'.repeat(64) ? published : null
    if (command === 'plugin_submit_and_grade') return { version: '1', score: 1, details: null }
    return null
  })
  const fromCourse = { ...element, content_inline: null, content_cid: 'a'.repeat(64) } as unknown as Element
  const wrapper = mount(PluginHost, { props: { element: fromCourse, enrollmentId: 'enr-1' }, global: { mocks: { $t: (key: string) => key } } })
  await flushPromises()
  wrapper.getComponent(PluginIframe).vm.$emit('submit', 5, { expression: 'sin(x)+sin(x)' }, null)
  await flushPromises()
  expect(invoke).toHaveBeenCalledWith('plugin_submit_and_grade', expect.objectContaining({ contentJson: published }))
  wrapper.unmount()
})

it('plays a lesson in the installed version it resolves to and grades by the plugin name', async () => {
  backend(() => Promise.resolve({ version: '1', score: 1, details: null }))
  const wrapper = mount(PluginHost, { props: { element, enrollmentId: 'enr-1' }, global: { mocks: { $t: (key: string) => key } } })
  await flushPromises()
  const lesson = { pluginId: 'did:key:z#runner', minVersion: '1.2.0' }
  expect(invoke).toHaveBeenCalledWith('plugin_ensure_installed', lesson)
  expect(invoke).toHaveBeenCalledWith('plugin_resolve', lesson)
  expect(invoke).toHaveBeenCalledWith('plugin_get_manifest', { pluginCid: 'cid-1-9' })
  expect(invoke).toHaveBeenCalledWith('plugin_list_permissions', { pluginId: 'did:key:z#runner' })
  expect(wrapper.getComponent(PluginIframe).vm.$attrs['plugin-cid']).toBe('cid-1-9')
  wrapper.getComponent(PluginIframe).vm.$emit('submit', 1, { answer: 1 }, null)
  await flushPromises()
  expect(invoke).toHaveBeenCalledWith('plugin_submit_and_grade', expect.objectContaining(lesson))
  wrapper.unmount()
})

/** A newer version of a camera plugin: the learner allowed the camera for an
 *  earlier version; this one declares `capabilities`. */
function mountNewerVersion(capabilities: string[]) {
  invoke.mockImplementation(async (command) => {
    if (command === 'plugin_resolve') return resolved
    if (command === 'plugin_get_manifest') return { ...manifest, kinds: ['interactive'], capabilities }
    if (command === 'plugin_list_permissions') {
      return [{ plugin_id: 'did:key:z#runner', capability: 'camera', scope: 'always', granted_at: '', granted_until: null }]
    }
    return undefined
  })
  return mount(PluginHost, { props: { element, enrollmentId: 'enr-1' }, global: { mocks: { $t: (key: string) => key } } })
}

it('camera consent carries to a newer version and only the capability it adds is asked for', async () => {
  const wrapper = mountNewerVersion(['camera', 'microphone'])
  await flushPromises()
  expect(invoke).toHaveBeenLastCalledWith('plugin_set_media_grants', { camera: true, microphone: false })
  const frame = wrapper.getComponent(PluginIframe)
  frame.vm.$emit('request-capability', 1, 'camera', '')
  await flushPromises()
  expect(resolveCapabilityRequest).toHaveBeenCalledWith(1, true)
  expect(wrapper.findComponent({ name: 'PermissionPrompt' }).exists()).toBe(false)
  frame.vm.$emit('request-capability', 2, 'microphone', '')
  await flushPromises()
  expect(resolveCapabilityRequest).not.toHaveBeenCalledWith(2, true)
  expect(wrapper.findComponent({ name: 'PermissionPrompt' }).props('capability')).toBe('microphone')
  wrapper.unmount()
})

it('a carried grant does not reach a version that no longer declares the capability', async () => {
  const wrapper = mountNewerVersion(['microphone'])
  await flushPromises()
  expect(invoke).toHaveBeenLastCalledWith('plugin_set_media_grants', { camera: false, microphone: false })
  wrapper.getComponent(PluginIframe).vm.$emit('request-capability', 1, 'camera', '')
  await flushPromises()
  expect(resolveCapabilityRequest).toHaveBeenCalledWith(1, false)
  expect(wrapper.findComponent({ name: 'PermissionPrompt' }).exists()).toBe(false)
  wrapper.unmount()
})
