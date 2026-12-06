import { expect, test } from '@playwright/test'
import { open } from './motionHelpers'

// The usage line under a chat answer: counts as the provider reported them,
// with the cached part only when the provider said some input was cached.
const SHOTS = process.env.CHAT_USAGE_SHOTS

for (const { name, width, height } of [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'small phone', width: 360, height: 800 },
]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the usage line shows cached input only when reported (${name}, ${theme})`, async ({ page }, info) => {
      await page.setViewportSize({ width, height })
      await open(page, '/chat')
      if (theme === 'dark') await page.evaluate(() => document.documentElement.classList.add('dark'))
      const lines = page.locator('.chat-attr')
      await expect(lines).toHaveCount(3)
      const cached = lines.filter({ hasText: 'cached' })
      await expect(cached).toHaveCount(1)
      await expect(cached).toContainText('2,006 in · 300 out · 1,920 cached')
      await expect(lines.filter({ hasText: ' in · ' })).toHaveCount(1)
      // Nothing scrolls sideways at phone width.
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      if (SHOTS) {
        await cached.scrollIntoViewIfNeeded()
        await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name.replace(' ', '-')}-${theme}.png` })
      }
    })
  }
}
