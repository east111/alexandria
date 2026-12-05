import { expect, test, type Page } from '@playwright/test'

/** What Tauri's drag script treats as a drag region (`"false"` opts out). */
const DRAG_REGION = '[data-tauri-drag-region]:not([data-tauri-drag-region="false"])'

/** The screens with no top bar, each with something that shows it rendered. */
const SCREENS = [
  { name: 'onboarding', query: 'screen=onboarding', ready: (page: Page) => page.getByRole('button', { name: 'Create account', exact: true }) },
  { name: 'profile picker', query: 'screen=motion&existing=1', ready: (page: Page) => page.getByRole('heading', { name: "Who's learning today?" }) },
  { name: 'lock screen', query: 'screen=lock', ready: (page: Page) => page.getByText('Locking…') },
  { name: 'failed lock screen', query: 'screen=lock&lock=failed', ready: (page: Page) => page.getByRole('button', { name: 'Retry' }) },
  { name: 'startup screen', query: 'screen=startup', ready: (page: Page) => page.getByText('Initializing…') },
] as const

async function open(page: Page, screen: typeof SCREENS[number], extra = '') {
  await page.goto(`/tests/desktop-ui/?${screen.query}${extra}`)
  await expect(screen.ready(page)).toBeVisible()
}

/** Waits for one-off transitions (a step sliding in) to finish. */
async function settle(page: Page) {
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
    .map((animation) => animation.finished.catch(() => undefined))))
}

/**
 * Scrolls each control to the middle of the strip, where its page can scroll
 * that far, and lists the controls that do not take a press there.
 */
async function controlsUnderTheStrip(page: Page) {
  await settle(page)
  return page.evaluate(() => {
    const clickable = 'a, button, input, select, textarea, label, summary, [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex="-1"]), [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="option"]'
    const scrollerOf = (element: Element): Element | null => {
      for (let node = element.parentElement; node; node = node.parentElement) {
        const { overflowY } = getComputedStyle(node)
        if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) return node
      }
      return null
    }
    const covered: string[] = []
    let checked = 0
    const y = 24
    for (const control of document.querySelectorAll<HTMLElement>(clickable)) {
      if (control.closest('[data-tauri-drag-region]')) continue
      let bounds = control.getBoundingClientRect()
      if (bounds.width === 0 || bounds.height === 0 || getComputedStyle(control).visibility === 'hidden') continue
      const scroller = scrollerOf(control)
      if (scroller) scroller.scrollTop += bounds.top + Math.min(bounds.height / 2, 20) - y
      bounds = control.getBoundingClientRect()
      if (bounds.top > y || bounds.bottom < y) continue
      const x = bounds.left + Math.min(bounds.width / 2, 12)
      if (x < 0 || x >= innerWidth) continue
      checked++
      const hit = document.elementFromPoint(x, y)
      if (!hit || !(control.contains(hit) || hit.closest('label') === control)) covered.push(control.outerHTML.slice(0, 120))
    }
    return { checked, covered }
  })
}

for (const screen of SCREENS) {
  for (const theme of ['light', 'dark']) {
    test(`${screen.name} (${theme}): the only drag region is a clear 48-pixel strip across the top`, async ({ page }) => {
      await open(page, screen, `&theme=${theme}`)
      const regions = page.locator(DRAG_REGION)
      await expect(regions).toHaveCount(1)
      const width = page.viewportSize()?.width
      expect(await regions.boundingBox()).toEqual({ x: 0, y: 0, width, height: 48 })
      const paint = await regions.evaluate((strip) => {
        const style = getComputedStyle(strip)
        return { color: style.backgroundColor, image: style.backgroundImage, shadow: style.boxShadow, border: style.borderTopWidth }
      })
      expect(paint).toEqual({ color: 'rgba(0, 0, 0, 0)', image: 'none', shadow: 'none', border: '0px' })
      // Across the band a press lands on the strip, or on a control above it.
      await settle(page)
      const hits = await page.evaluate(() => Array.from({ length: 11 }, (_, step) => {
        const hit = document.elementFromPoint(Math.min(innerWidth - 1, (innerWidth * step) / 10), 24)
        if (hit?.matches('[data-tauri-drag-region]')) return 'strip'
        return hit?.closest('a, button, input, select, textarea, label, summary, [tabindex]:not([tabindex="-1"]), [role]') ? 'control' : hit?.outerHTML.slice(0, 80)
      }))
      expect(hits.filter((hit) => hit !== 'strip' && hit !== 'control')).toEqual([])
      expect(hits).toContain('strip')
    })
  }

  test(`${screen.name}: the strip is not announced and takes no Tab stop`, async ({ page }) => {
    await open(page, screen)
    const strip = page.locator(DRAG_REGION)
    await expect(strip).toHaveAccessibleName('')
    expect(await strip.ariaSnapshot()).toBe('')
    for (let presses = 0; presses < 40; presses++) {
      await page.keyboard.press('Tab')
      expect(await strip.evaluate((element) => element.contains(document.activeElement))).toBe(false)
    }
  })

  test(`${screen.name}: every control that scrolls under the strip sits above it`, async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 360 })
    await open(page, screen)
    const result = await controlsUnderTheStrip(page)
    expect(result.covered).toEqual([])
    if (screen.name === 'onboarding' || screen.name === 'profile picker') expect(result.checked).toBeGreaterThan(0)
  })
}

test('onboarding: a control under the strip takes the click', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 360 })
  await open(page, SCREENS[0])
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'What brings you here?' })).toBeVisible()
  const second = await controlsUnderTheStrip(page)
  expect(second.covered).toEqual([])
  expect(second.checked).toBeGreaterThan(0)
  const back = page.getByRole('button', { name: 'Back', exact: true })
  // Scroll the page until the Back button sits inside the top 48 pixels.
  await back.evaluate((button) => {
    for (let node = button.parentElement; node; node = node.parentElement) {
      const { overflowY } = getComputedStyle(node)
      if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
        node.scrollTop += button.getBoundingClientRect().top - 8
        return
      }
    }
  })
  const bounds = await back.boundingBox()
  expect(bounds?.y).toBeGreaterThanOrEqual(0)
  expect((bounds?.y ?? 99) + Math.min(bounds?.height ?? 0, 16)).toBeLessThan(48)
  // A pointer press at a fixed point inside the strip (a locator click would
  // scroll the button out from under anything covering it).
  await page.mouse.click((bounds?.x ?? 0) + 8, (bounds?.y ?? 0) + 8)
  await expect(page.getByRole('button', { name: 'Create account', exact: true })).toBeVisible()
})

for (const platform of ['ios', 'android']) {
  for (const screen of SCREENS) {
    test(`${screen.name} on ${platform}: nothing is a drag region`, async ({ page }) => {
      await open(page, screen, `&platform=${platform}`)
      await expect(page.locator('[data-tauri-drag-region]')).toHaveCount(0)
    })
  }
}
