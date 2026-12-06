import { expect, test, type Page } from '@playwright/test'

// The Studio draft review panel in the real course editor, over the fake
// host in `courseEditorBackend.ts`: asking for summary, quiz, hint ladder
// and flashcards shows where each request goes first; every draft arrives
// labelled machine-made with Keep, Edit and Discard, by mouse and by
// keyboard, in light and dark, at desktop and phone width.

interface DraftFixture {
  control: { draftReply: 'valid' | 'malformed' }
  called: (command: string) => { command: string, args: Record<string, unknown> }[]
}

const fixture = (page: Page) => page.evaluate(() => (window as unknown as { courseEditorFixture: DraftFixture }).courseEditorFixture.control)
const called = (page: Page, command: string) =>
  page.evaluate((name) => (window as unknown as { courseEditorFixture: DraftFixture }).courseEditorFixture.called(name), command)
const malformed = (page: Page) =>
  page.evaluate(() => { (window as unknown as { courseEditorFixture: DraftFixture }).courseEditorFixture.control.draftReply = 'malformed' })

const SIZES = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'small phone', width: 360, height: 800 },
]

async function open(page: Page, theme = 'light', images = false) {
  await page.goto(`/tests/desktop-ui/?screen=course-editor&theme=${theme}${images ? '&draftImages=1' : ''}`)
  // The editor's first load waits on a cold dev server when many specs start at once.
  await expect(page.locator('[data-outline-element]')).toHaveCount(2, { timeout: 15000 })
}

/** Opens the setup form, optionally selects a draft kind, checks destination, and asks. */
async function ask(page: Page, kind: 'summary' | 'quiz' | 'hint_ladder' | 'flashcards' = 'summary') {
  await page.locator('[data-draft-open]').click()
  const setup = page.locator('[data-draft-setup]')
  if (kind !== 'hint_ladder') {
    await setup.locator('[data-draft-kind]').selectOption(kind)
    await expect(setup.locator('[data-draft-destination]')).toHaveText(
      'Sends the lesson title and text to Llama on this laptop (on this device, 127.0.0.1:11434).',
    )
    if (kind === 'summary') {
      await setup.locator('[data-draft-connection]').selectOption({ label: 'Hosted small model' })
      await expect(setup.locator('[data-draft-destination]')).toHaveText(
        'Sends the lesson title and text to Hosted small model (hosted, api.example.com).',
      )
      await setup.locator('[data-draft-connection]').selectOption({ label: 'Llama on this laptop' })
    }
  } else {
    await expect(setup.locator('[data-draft-destination]')).toHaveText(
      'Sends this question, its options and its answer to Llama on this laptop (on this device, 127.0.0.1:11434).',
    )
  }
  await setup.getByRole('button', { name: 'Ask for a draft' }).click()
  const panel = page.locator('[data-draft-panel]')
  await expect(panel).toHaveAttribute('data-status', 'review')
  await expect(panel).toHaveAttribute('data-draft-kind', kind)
  return panel
}

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

for (const theme of ['light', 'dark']) {
  for (const size of SIZES) {
    test(`${theme}, ${size.name}: summary draft arrives labelled machine-made and Keep makes it reviewed lesson content`, async ({ page }, info) => {
      await page.setViewportSize({ width: size.width, height: size.height })
      await open(page, theme)
      const panel = await ask(page, 'summary')

      const [prepared] = await called(page, 'studio_prepare_draft')
      expect(prepared?.args).toEqual({ courseId: 'course-induction', elementId: 'element-text', kind: 'summary', connectionId: 'conn-local' })
      await expect(panel.locator('[data-draft-label]')).toHaveText('Machine-made · review')
      await expect(panel.locator('[data-draft-summary]')).toHaveText('House rules keep everyone safe on the floor.')
      await expect(panel.locator('[data-draft-term] dt')).toHaveText(['PPE', 'Lockout'])
      await expect(panel.getByRole('button', { name: 'Keep', exact: true })).toBeVisible()
      await expect(panel.getByRole('button', { name: 'Edit' })).toBeVisible()
      await expect(panel.getByRole('button', { name: 'Discard' })).toBeVisible()
      await noSideScroll(page)
      await panel.screenshot({ path: info.outputPath(`draft-summary-${theme}-${size.width}.png`) })

      await panel.getByRole('button', { name: 'Keep', exact: true }).click()
      await expect(panel.locator('[data-draft-label]')).toHaveText('Reviewed')
      await expect(panel).toHaveAttribute('data-status', 'applied')
      const [kept] = await called(page, 'studio_keep_draft')
      expect(JSON.parse(String(kept?.args.text))).toEqual({
        summary: 'House rules keep everyone safe on the floor.',
        key_terms: [{ term: 'PPE', definition: 'Protective equipment you wear.' }, { term: 'Lockout', definition: 'Isolating a machine before work.' }],
      })
      expect(kept?.args.labels).toEqual({
        summary_heading: 'Summary',
        key_terms_heading: 'Key terms',
      })
      await noSideScroll(page)
    })

    test(`${theme}, ${size.name}: quiz, hint ladder and flashcards review cleanly and become course content`, async ({ page }, info) => {
      await page.setViewportSize({ width: size.width, height: size.height })
      await open(page, theme)

      // 1. Quiz draft on the text lesson
      const quizPanel = await ask(page, 'quiz')
      await expect(quizPanel.locator('[data-draft-label]')).toHaveText('Machine-made · review')
      await expect(quizPanel.locator('[data-draft-question]')).toHaveCount(2)
      await expect(quizPanel.locator('[data-draft-option-correct="true"]')).toHaveCount(2)
      await noSideScroll(page)
      await quizPanel.screenshot({ path: info.outputPath(`draft-quiz-${theme}-${size.width}.png`) })

      await quizPanel.getByRole('button', { name: 'Keep', exact: true }).click()
      await expect(quizPanel.locator('[data-draft-label]')).toHaveText('Reviewed')
      await expect(quizPanel).toHaveAttribute('data-status', 'applied')
      // Kept quiz appears in the course outline right after the text lesson.
      await expect(page.locator('[data-outline-element]')).toHaveCount(3)
      await expect(page.locator('[data-outline-element]').nth(1)).toContainText('House rules quiz')

      // 2. Flashcards draft on the text lesson
      const cardsPanel = await ask(page, 'flashcards')
      await expect(cardsPanel.locator('[data-draft-label]')).toHaveText('Machine-made · review')
      await expect(cardsPanel.locator('[data-draft-card] dt')).toHaveText(['PPE', 'Lockout'])
      await noSideScroll(page)
      await cardsPanel.screenshot({ path: info.outputPath(`draft-flashcards-${theme}-${size.width}.png`) })

      await cardsPanel.getByRole('button', { name: 'Keep', exact: true }).click()
      await expect(cardsPanel.locator('[data-draft-label]')).toHaveText('Reviewed')
      await expect(cardsPanel).toHaveAttribute('data-status', 'applied')

      // 3. Hint ladder draft on the newly kept practice quiz
      await page.locator('[data-outline-element]', { hasText: 'House rules quiz' }).click()
      const hintPanel = await ask(page, 'hint_ladder')
      await expect(hintPanel.locator('[data-draft-label]')).toHaveText('Machine-made · review')
      await expect(hintPanel.locator('[data-draft-hint]')).toHaveCount(3)
      await noSideScroll(page)
      await hintPanel.screenshot({ path: info.outputPath(`draft-hints-${theme}-${size.width}.png`) })

      await hintPanel.getByRole('button', { name: 'Keep', exact: true }).click()
      await expect(hintPanel.locator('[data-draft-label]')).toHaveText('Reviewed')
      await expect(hintPanel).toHaveAttribute('data-status', 'applied')
      await expect(page.locator('[data-quiz-editor-hints] li')).toHaveCount(3)
      await noSideScroll(page)
    })
  }
}

test('by keyboard: Edit focuses the summary, Escape cancels, and Keep edits keeps the author\'s text', async ({ page }) => {
  await open(page)
  const panel = await ask(page, 'summary')
  const edit = panel.getByRole('button', { name: 'Edit' })
  await edit.focus()
  await page.keyboard.press('Enter')
  const summary = panel.getByLabel('Summary')
  await expect(summary).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(panel.locator('[data-draft-summary]')).toBeVisible()

  await panel.getByRole('button', { name: 'Edit' }).focus()
  await page.keyboard.press('Space')
  await expect(summary).toBeFocused()
  await summary.fill('My own words about the house rules.')
  await panel.getByLabel('Definition').first().fill('Gloves, glasses and boots.')
  await panel.getByRole('button', { name: 'Keep edits' }).focus()
  await page.keyboard.press('Enter')
  await expect(panel.locator('[data-draft-label]')).toHaveText('Edited and reviewed')
  const [kept] = await called(page, 'studio_keep_draft')
  const text = JSON.parse(String(kept?.args.text)) as { summary: string, key_terms: { definition: string }[] }
  expect(text.summary).toBe('My own words about the house rules.')
  expect(text.key_terms[0]?.definition).toBe('Gloves, glasses and boots.')
})

test('by keyboard: Edit works on quiz, flashcards and hint ladder drafts', async ({ page }) => {
  await open(page)

  // Quiz edit
  const quizPanel = await ask(page, 'quiz')
  await quizPanel.getByRole('button', { name: 'Edit' }).click()
  const firstQuestion = quizPanel.getByLabel('Question', { exact: true }).first()
  await expect(firstQuestion).toBeFocused()
  await firstQuestion.fill('Which step comes before servicing a machine?')
  await quizPanel.getByRole('button', { name: 'Keep edits' }).click()
  await expect(quizPanel.locator('[data-draft-label]')).toHaveText('Edited and reviewed')

  await expect(quizPanel.locator('[data-draft-question]').first()).toContainText('Which step comes before servicing a machine?')

  // Flashcards edit
  const cardsPanel = await ask(page, 'flashcards')
  await cardsPanel.getByRole('button', { name: 'Edit' }).click()
  const firstFront = cardsPanel.getByLabel('Front', { exact: true }).first()
  await expect(firstFront).toBeFocused()
  await firstFront.fill('Protective gear')
  await cardsPanel.getByRole('button', { name: 'Keep edits' }).click()
  await expect(cardsPanel.locator('[data-draft-label]')).toHaveText('Edited and reviewed')

  // Hint ladder edit
  await page.locator('[data-outline-element]', { hasText: 'House rules quiz' }).click()
  const hintPanel = await ask(page, 'hint_ladder')
  await hintPanel.getByRole('button', { name: 'Edit' }).click()
  const firstHint = hintPanel.getByLabel('Hint 1', { exact: true })
  await expect(firstHint).toBeFocused()
  await firstHint.fill('Start by cutting power to the machine.')
  await hintPanel.getByRole('button', { name: 'Keep edits' }).click()
  await expect(hintPanel.locator('[data-draft-label]')).toHaveText('Edited and reviewed')
  await expect(page.locator('[data-quiz-editor-hints] li').first()).toHaveText('Start by cutting power to the machine.')
})

test('Discard by keyboard removes the draft and stores nothing', async ({ page }) => {
  await open(page)
  const panel = await ask(page, 'summary')
  await panel.getByRole('button', { name: 'Discard' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-draft-panel]')).toHaveCount(0)
  expect(await called(page, 'studio_discard_draft')).toHaveLength(1)
  expect(await called(page, 'studio_keep_draft')).toHaveLength(0)
})

test('an unreviewed draft holds publishing until the author decides', async ({ page }) => {
  await open(page)
  await ask(page, 'quiz')
  await page.getByRole('navigation', { name: 'Course creation stages' }).getByRole('button').last().click()
  await expect(page.getByText('Keep, edit or discard the machine-made drafts in: House rules')).toBeVisible()
})

test('a malformed reply is discarded with the lesson untouched, and can be asked for again', async ({ page }) => {
  await open(page)
  await malformed(page)
  await page.locator('[data-draft-open]').click()
  await page.locator('[data-draft-kind]').selectOption('flashcards')
  await page.getByRole('button', { name: 'Ask for a draft' }).click()
  const panel = page.locator('[data-draft-panel]')
  await expect(panel).toHaveAttribute('data-status', 'failed')
  await expect(panel.getByRole('alert')).toContainText('discarded')
  await expect(panel.locator('[data-draft-label]')).toHaveCount(0)
  expect((await fixture(page)).draftReply).toBe('malformed')
  await expect(panel.getByRole('button', { name: 'Try again' })).toBeVisible()
})

for (const theme of ['light', 'dark']) {
  for (const size of SIZES) {
    test(`${theme}, ${size.name}: the author previews one image before sending and reviews its description`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height })
      await open(page, theme, true)
      await page.getByRole('button', { name: 'Draft image description' }).click()
      const setup = page.locator('[data-draft-setup]')
      await expect(setup.getByText('This connection does not accept images.')).toBeVisible()
      await setup.locator('[data-draft-connection]').selectOption('conn-hosted')
      await setup.getByLabel('Lesson image').selectOption('1')
      await setup.getByRole('button', { name: 'Preview request' }).click()
      const panel = page.locator('[data-draft-panel]')
      await expect(panel).toHaveAttribute('data-status', 'prepared')
      await expect(panel.getByRole('img', { name: 'Image 2' })).toBeVisible()
      await expect(panel.getByText('Emergency stop button')).toBeVisible()
      await expect(panel.locator('[data-draft-destination]')).toContainText('small · https://api.example.com/v1')
      expect(await called(page, 'studio_send_draft')).toHaveLength(0)
      await panel.getByRole('button', { name: 'Ask for a draft' }).click()
      await expect(panel.locator('[data-draft-label]')).toHaveText('Machine-made · review')
      await expect(panel.getByText('A red stop button.')).toBeVisible()
      await panel.getByRole('button', { name: 'Edit' }).click()
      await panel.getByLabel('Image description').fill('A round red button.')
      await panel.getByRole('button', { name: 'Keep edits' }).click()
      await expect(panel.locator('[data-draft-label]')).toHaveText('Edited and reviewed')
      await expect(panel.getByText('A round red button.')).toBeVisible()
      expect(await called(page, 'studio_send_draft')).toHaveLength(1)
      await noSideScroll(page)
    })
  }
}
