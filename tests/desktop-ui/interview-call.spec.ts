import { expect, test } from '@playwright/test'
import { callRecord, controlBar, NARROW_DESKTOP, openCall, scrollingAncestors, scrollsInside, stage, transcriptList, VIEWPORTS } from './callFixture'

// The interviewer's and the panel seat's call fit the window: video on the
// stage and the controls on screen at every width (interviews visual pass,
// slice 1).

const SEATS = { interviewer: 'own', 'panel seat': 'panel' } as const

for (const [who, seat] of Object.entries(SEATS)) {
  for (const people of [2, 4]) {
    test(`the ${who}'s call shows ${people} people and opens no device, room or network`, async ({ page }) => {
      const { offOrigin } = await openCall(page, { seat, people })
      const tiles = stage(page).getByRole('article')
      await expect(tiles).toHaveCount(people)
      const names = await page.evaluate(() => (window as unknown as { callFixture: { people: { name: string }[] } }).callFixture.people.map(person => person.name))
      for (const name of names) await expect(tiles.getByRole('img', { name })).toBeVisible()
      const record = await callRecord(page)
      expect(record.forbidden).toEqual([])
      expect(record.media).toEqual([])
      expect(offOrigin()).toEqual([])
    })
  }

  for (const theme of ['light', 'dark'] as const) {
    for (const [size, viewport] of Object.entries(VIEWPORTS)) {
      test(`the ${who}'s stage and tiles have a size (${size}, ${theme})`, async ({ page }) => {
        await openCall(page, { seat, people: 4, theme, viewport })
        const box = await stage(page).boundingBox()
        // A collapsed stage still measures its 2 px tile border, so require a real stage and tile box.
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(120)
        for (const tile of await stage(page).getByRole('article').all()) {
          const tileBox = await tile.boundingBox()
          expect(tileBox?.width ?? 0).toBeGreaterThanOrEqual(48)
          expect(tileBox?.height ?? 0).toBeGreaterThanOrEqual(27)
        }
      })

      test(`the ${who}'s controls stay on screen with a long transcript (${size}, ${theme})`, async ({ page }) => {
        await openCall(page, { seat, transcript: 40, theme, viewport })
        await expect(transcriptList(page).getByRole('article')).toHaveCount(40)
        const bar = await controlBar(page).boundingBox()
        expect(bar).not.toBeNull()
        expect(bar!.x).toBeGreaterThanOrEqual(0)
        expect(bar!.y).toBeGreaterThanOrEqual(0)
        expect(bar!.x + bar!.width).toBeLessThanOrEqual(viewport.width + 0.5)
        expect(bar!.y + bar!.height).toBeLessThanOrEqual(viewport.height + 0.5)
        // Nothing around the controls scrolls them away; the transcript scrolls in its column.
        expect(await scrollingAncestors(page, 'call-controls')).toEqual([])
        expect(await scrollsInside(page, 'call-transcript')).toBe(true)
      })
    }
  }

  test(`the ${who}'s columns fit beside the open sidebar at 1100 pixels`, async ({ page }) => {
    await openCall(page, { seat, viewport: NARROW_DESKTOP })
    // The content area is the app's main region beside the sidebar.
    const content = await page.locator('main').first().boundingBox()
    const columns = page.getByTestId('call-column')
    await expect(columns.first()).toBeVisible()
    for (const column of await columns.all()) {
      const box = await column.boundingBox()
      expect(box).not.toBeNull()
      expect(box!.width).toBeGreaterThan(0)
      expect(box!.x).toBeGreaterThanOrEqual(content!.x - 0.5)
      expect(box!.x + box!.width).toBeLessThanOrEqual(content!.x + content!.width + 0.5)
    }
  })
}
