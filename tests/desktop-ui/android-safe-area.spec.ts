import { expect, test } from '@playwright/test'
import { appTopBar, box, openShell } from './appShellHelpers'

test('a landscape phone clears the cutout and the system navigation buttons', async ({ page }) => {
  await openShell(page, '/home', { viewport: { width: 915, height: 412 } })
  await page.evaluate(() => {
    const root = document.documentElement.style
    root.setProperty('--sal', '52px')
    root.setProperty('--sar', '48px')
  })

  const bar = await box(appTopBar(page))
  expect(bar?.left).toBe(52)
  expect(bar?.right).toBe(867)
})

test('the landscape player keeps its footer above the gesture bar', async ({ page }) => {
  await openShell(page, '/learn/course-sorting', { viewport: { width: 915, height: 412 } })
  const next = page.getByRole('button', { name: 'Next' })
  await expect(next).toBeVisible()
  const before = await next.boundingBox()
  if (!before) throw new Error('Next has no rendered bounds')
  await page.evaluate(() => document.documentElement.style.setProperty('--sab', '24px'))
  await expect.poll(async () => (await next.boundingBox())?.y).toBe(before.y - 24)
})
