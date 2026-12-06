import { expect, test } from '@playwright/test'

test('an unknown network cost leaves the download decision with the learner', async ({ page }) => {
  await page.goto('/tests/desktop-ui/?screen=system-settings&path=/settings/system&previewPack=unknown-cost')
  const pack = page.getByRole('region', { name: 'On-device search pack' })
  const download = pack.getByRole('button', { name: 'Download', exact: true })
  await download.click()
  await expect(pack).toContainText('This network’s data cost is unknown. Download 135.1 MB?')
  await pack.getByRole('button', { name: 'Cancel' }).click()
  await expect(pack).not.toContainText('Installed')
  await download.click()
  await expect(pack).toContainText('data cost is unknown')
  await download.click()
  await expect(pack).toContainText('Installed')
})

for (const [width, height, theme] of [[360, 800, 'light'], [390, 844, 'dark'], [1280, 800, 'light']] as const) {
  test(`manage a metered search pack at ${width}px in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme })
    await page.setViewportSize({ width, height })
    await page.goto(`/tests/desktop-ui/?screen=system-settings&path=/settings/system&theme=${theme}`)
    const pack = page.getByRole('region', { name: 'On-device search pack' })
    await expect(pack).toContainText('135.1 MB', { timeout: 30_000 })
    expect(await page.locator('html').evaluate(el => el.classList.contains('dark'))).toBe(theme === 'dark')
    await pack.getByRole('button', { name: 'Download', exact: true }).click()
    await expect(pack).toContainText('135.1 MB on this metered connection')
    await pack.getByRole('button', { name: 'Cancel', exact: true }).click()
    await pack.getByRole('button', { name: 'Download', exact: true }).click()
    await pack.getByRole('button', { name: 'Use metered data' }).click()
    await expect(pack).toContainText('Installed')
    await pack.getByRole('button', { name: 'Remove', exact: true }).click()
    await expect(pack.getByRole('button', { name: 'Download', exact: true })).toBeVisible()
    expect(await pack.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  })
}
