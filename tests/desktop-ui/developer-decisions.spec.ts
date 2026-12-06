import { expect, test } from '@playwright/test'

const settingsUrl = '/tests/desktop-ui/?screen=system-settings&path=/settings/developer'

test('Developer can switch a profile between local and configured decisions', async ({ page }) => {
  await page.goto(settingsUrl + '&developer')
  const toggle = page.getByRole('switch', { name: 'Use local decisions only' })
  await expect(toggle).toBeVisible()
  await expect(toggle).not.toBeChecked()

  const savedValue = () => page.evaluate(async () => {
    const { invoke } = (window as unknown as {
      __TAURI_INTERNALS__: { invoke: (cmd: string) => Promise<{ key: string; current_value: string }[]> }
    }).__TAURI_INTERNALS__
    return (await invoke('list_settings')).find(entry => entry.key === 'dev.local_decisions_only')?.current_value
  })

  await toggle.click()
  await expect(toggle).toBeChecked()
  expect(await savedValue()).toBe('true')
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  expect(await savedValue()).toBe('false')
})

test('production settings omit the developer switch on a direct link', async ({ page }) => {
  await page.goto(settingsUrl)
  await expect(page.getByRole('heading', { name: 'Account', exact: true })).toBeVisible()
  await expect(page.getByRole('switch', { name: 'Use local decisions only' })).toHaveCount(0)
})
