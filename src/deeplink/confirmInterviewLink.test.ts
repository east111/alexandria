import { describe, expect, it } from 'vitest'
import { confirmInterviewLink, useInterviewLinkConfirm } from './confirmInterviewLink'

describe('confirmInterviewLink', () => {
  it('shows the host until answered, then resolves with the answer', async () => {
    const dialog = useInterviewLinkConfirm()
    const asked = confirmInterviewLink('cloud.example.org')
    expect(dialog.host.value).toBe('cloud.example.org')
    dialog.answer(true)
    await expect(asked).resolves.toBe(true)
    expect(dialog.host.value).toBeNull()
  })

  it('answers an older question "no" when a newer one arrives', async () => {
    const dialog = useInterviewLinkConfirm()
    const first = confirmInterviewLink('one.example')
    const second = confirmInterviewLink('two.example')
    await expect(first).resolves.toBe(false)
    expect(dialog.host.value).toBe('two.example')
    dialog.answer(false)
    await expect(second).resolves.toBe(false)
    expect(dialog.host.value).toBeNull()
  })
})
