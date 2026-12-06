import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'
import en from '@/locales/en'
import { confirmInterviewLink } from '@/deeplink/confirmInterviewLink'
import InterviewLinkConfirm from './InterviewLinkConfirm.vue'

const i18n = () => createI18n({ legacy: false, locale: 'en', messages: { en } })

afterEach(() => { document.body.innerHTML = '' })

function buttonNamed(name: string): HTMLButtonElement {
  const button = [...document.body.querySelectorAll('button')].find(b => b.textContent?.trim() === name)
  if (!button) throw new Error(`no button named ${name}`)
  return button
}

it('names the server and opens the interview on the one clear button', async () => {
  const wrapper = mount(InterviewLinkConfirm, { global: { plugins: [i18n()] }, attachTo: document.body })
  const asked = confirmInterviewLink('cloud.example.org')
  await flushPromises()
  const body = document.body.querySelector('[data-testid="panel-link-confirm"]')
  expect(body?.textContent).toBe('This link opens an interview hosted at cloud.example.org. Alexandria will contact that server, and it will see your network address.')
  expect(document.body.textContent).toContain('Open this interview?')
  buttonNamed('Open interview').click()
  await expect(asked).resolves.toBe(true)
  wrapper.unmount()
})

it('cancel answers no, and so does locking the profile while it is open', async () => {
  const wrapper = mount(InterviewLinkConfirm, { global: { plugins: [i18n()] }, attachTo: document.body })
  const cancelled = confirmInterviewLink('cloud.example.org')
  await flushPromises()
  buttonNamed('Cancel').click()
  await expect(cancelled).resolves.toBe(false)

  const interrupted = confirmInterviewLink('cloud.example.org')
  await flushPromises()
  wrapper.unmount()
  await expect(interrupted).resolves.toBe(false)
})
