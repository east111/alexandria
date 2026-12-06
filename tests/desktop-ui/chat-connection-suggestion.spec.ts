import { expect, test, type Page } from '@playwright/test'

// Connection setup (`ChatConnectionForm`): when a new connection's model list
// includes a small model, setup suggests it with a short reason naming no
// provider, lets the person use it or choose another model, and never shows or
// overrides a choice the person has already entered — in light and dark, at
// desktop and phone widths.

const SIZES = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'small phone', width: 360, height: 800 },
]

async function open(page: Page, theme = 'light', small = true) {
  await page.goto(`/tests/desktop-ui/?screen=chat-connection&theme=${theme}&small=${small ? '1' : '0'}`)
  await expect(page.getByRole('button', { name: /Use an API key/ })).toBeVisible({ timeout: 15000 })
}

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

for (const theme of ['light', 'dark']) {
  for (const size of SIZES) {
    test(`${theme}, ${size.name}: suggests a small model for a new connection and leaves an existing choice alone`, async ({ page }, info) => {
      await page.setViewportSize({ width: size.width, height: size.height })
      await open(page, theme, true)

      await page.getByRole('button', { name: /Use an API key/ }).click()
      await page.locator('input[type="password"]').fill('sk-test-key')
      await page.locator('[data-list-models]').click()

      const suggestion = page.locator('[data-model-suggestion]')
      await expect(suggestion).toBeVisible()
      await expect(suggestion).toContainText('claude-haiku-5-5')
      await expect(suggestion).toContainText('Good for everyday tutoring and chat; costs less')
      await noSideScroll(page)
      await page.screenshot({ path: info.outputPath(`chat-connection-suggestion-${theme}-${size.width}.png`) })

      // Accepting the suggestion fills the model field and hides the suggestion banner.
      await suggestion.getByRole('button', { name: 'Use' }).click()
      const modelInput = page.locator('[data-model-input]')
      await expect(modelInput).toHaveValue('claude-haiku-5-5')
      await expect(suggestion).toHaveCount(0)

      // Choosing another model and re-listing leaves that choice unchanged with no suggestion.
      await page.locator('[data-model-option]', { hasText: 'claude-opus-5-5' }).click()
      await expect(modelInput).toHaveValue('claude-opus-5-5')
      await page.locator('[data-list-models]').click()
      await expect(modelInput).toHaveValue('claude-opus-5-5')
      await expect(suggestion).toHaveCount(0)
      await noSideScroll(page)
    })
  }
}

test('shows no suggestion when a listing contains no small model', async ({ page }) => {
  await open(page, 'light', false)
  await page.getByRole('button', { name: /Use an API key/ }).click()
  await page.locator('input[type="password"]').fill('sk-test-key')
  await page.locator('[data-list-models]').click()

  await expect(page.locator('[data-model-option]')).toHaveCount(2)
  await expect(page.locator('[data-model-suggestion]')).toHaveCount(0)
})
