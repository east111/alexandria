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
      // Any scroll up.
      await scrollLesson(page, body, -40)
      await expectShown(page)
      // A tap on the text.
      await scrollLesson(page, body, 400)
      await expectHidden(page)
      await body.getByText(/Bubble sort, step 6:/).click()
      await expectShown(page)
      // Tab into the footer, without moving the lesson.
      await scrollLesson(page, body, 400)
      await expectHidden(page)
      const before = await body.evaluate(el => ({ top: el.getBoundingClientRect().top, scroll: el.scrollTop }))
      await page.getByRole('link', { name: 'further reading' }).focus()
      await page.keyboard.press('Tab')
      // Previous is disabled in the first lesson; Feedback is the footer's first stop.
      await expect(page.getByRole('button', { name: 'Feedback' })).toBeFocused()
      await expectShown(page)
      expect(await body.evaluate(el => el.getBoundingClientRect().top)).toBe(before.top)
      // The end of the lesson.
      await body.evaluate(el => el.scrollTo({ top: 0 }))
      await scrollLesson(page, body, 300)
      await expectHidden(page)
      await body.evaluate(el => el.scrollTo({ top: el.scrollHeight }))
      await expectShown(page)
      // Entering the next lesson, from hidden.
      await body.evaluate(el => el.scrollTo({ top: 0 }))
      await scrollLesson(page, body, 400)
      await expectHidden(page)
      await page.keyboard.press('ArrowRight')
      await expect(lessonBody(page).getByText(/Insertion sort, step 1:/)).toBeVisible()
      await expectShown(page)
    })
  }
}

const STATIC_LESSONS = [
  { kind: 'quiz', path: '/learn/course-mixed?element=quiz-mixed', ready: (page: Page) => page.getByText('Which pass places item 1?') },
  { kind: 'plugin', path: '/learn/course-mixed?element=plugin-mixed', ready: (page: Page) => page.getByRole('button', { name: /Open chapters.*Sort it yourself/ }) },
  { kind: 'video', path: '/learn/tutorial-recursion', ready: (page: Page) => page.getByRole('button', { name: /Open chapters.*The base case/ }) },
] as const

for (const lesson of STATIC_LESSONS) {
  test(`bars never hide in a ${lesson.kind} lesson on a phone`, async ({ page }) => {
    await openShell(page, lesson.path, { viewport: PHONES[0] })
    await expect(lesson.ready(page)).toBeVisible()
    const body = lessonBody(page)
    await expectShown(page)
    await scrollLesson(page, body, 600)
    await body.evaluate(el => el.scrollBy({ top: 600 }))
    await page.waitForTimeout(300)
    await expectShown(page)
    await expect(page.locator('[data-reading-rail]')).toHaveCount(0)
  })
}

test('bars never hide in a text lesson at 1280x800', async ({ page }) => {
  await openShell(page, '/learn/course-sorting', { viewport: { width: 1280, height: 800 } })
  const body = lessonBody(page)
  await expect(body.getByText(/Bubble sort, step 1:/)).toBeVisible()
  const footer = page.locator('[data-player-footer]')
  const before = await footer.boundingBox()
  await scrollLesson(page, body, 600)
  await page.waitForTimeout(300)
  expect(await footer.boundingBox()).toEqual(before)
  await expect(page.locator('[data-reading-rail]')).toHaveCount(0)
})

// The player holds no course note field on phones (notes are saved from
// chat); the lesson feedback comment is its text field.
test('a focused text field or open keyboard keeps the bars while the lesson scrolls', async ({ page }) => {
  await openShell(page, '/learn/course-sorting', { viewport: PHONES[0] })
  const body = lessonBody(page)
  await expect(body.getByText(/Bubble sort, step 1:/)).toBeVisible()
  await page.getByRole('button', { name: 'Feedback' }).click()
  const comment = page.getByRole('dialog').getByRole('textbox')
  await comment.focus()
  for (let n = 0; n < 4; n++) {
    await body.evaluate(el => el.scrollBy({ top: 150 }))
    await page.waitForTimeout(50)
  }
  await page.waitForTimeout(300)
  await expectShown(page)
  // The keyboard alone (iOS sets `keyboard-open` on the root while it is up).
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.locator('html').evaluate(el => el.classList.add('keyboard-open'))
  for (let n = 0; n < 4; n++) {
    await body.evaluate(el => el.scrollBy({ top: 150 }))
    await page.waitForTimeout(50)
  }
  await page.waitForTimeout(300)
  await expectShown(page)
  await page.locator('html').evaluate(el => el.classList.remove('keyboard-open'))
  await scrollLesson(page, body, 300)
  await expectHidden(page)
})
