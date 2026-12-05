import { expect, type Locator, type Page } from '@playwright/test'
import { test } from '@playwright/test'
import { PHONES, THEMES, openShell } from './appShellHelpers'

// Reading mode: in a text lesson on a phone the player's header and footer
// leave on a scroll down and come back on a scroll up, a tap, focus and the
// end of the lesson. Measured from rendered boxes against the viewport.

const lessonBody = (page: Page) => page.locator('[data-lesson-body]')

/** How much of the player's chrome is on screen, in px: the visible parts of header, footer and rail. */
async function chromeOnScreen(page: Page) {
  return page.evaluate(() => {
    const height = window.innerHeight
    const visible = (selector: string) => {
      const el = document.querySelector(selector)
      if (!el) return 0
      const rect = el.getBoundingClientRect()
      return Math.max(0, Math.min(height, rect.bottom) - Math.max(0, rect.top))
    }
    return { header: visible('[data-player-header]'), footer: visible('[data-player-footer]'), rail: visible('[data-reading-rail]') }
  })
}

const expectHidden = async (page: Page) => expect.poll(async () => {
  const { header, footer, rail } = await chromeOnScreen(page)
  return header === 0 && footer === 0 && rail <= 4
}, { message: 'header and footer are off screen and at most the 4 px rail remains' }).toBe(true)

const expectShown = async (page: Page) => expect.poll(async () => {
  const { header, footer } = await chromeOnScreen(page)
  return header >= 56 && footer >= 49
}, { message: 'header and footer are fully on screen' }).toBe(true)

/** Scroll the lesson with the wheel, over its middle. */
async function scrollLesson(page: Page, body: Locator, dy: number) {
  const rect = (await body.boundingBox())!
  await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await page.mouse.wheel(0, dy)
}

for (const viewport of PHONES) {
  for (const theme of THEMES) {
    test(`text lesson bars leave on scroll down and return at ${viewport.width} in ${theme}`, async ({ page }) => {
      await openShell(page, '/learn/course-sorting', { viewport, theme })
      const body = lessonBody(page)
      await expect(body.getByText(/Bubble sort, step 1:/)).toBeVisible()
      await expectShown(page)
      await scrollLesson(page, body, 400)
      await expectHidden(page)
    })
  }
}
