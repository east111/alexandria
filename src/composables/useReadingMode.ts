/** Downward scroll, in px, before the player's bars leave a text lesson. */
export const READING_HIDE_THRESHOLD = 24

export interface ReadingChromeInput {
  /** Whether the header and footer are shown now. */
  shown: boolean
  lessonType: string | null | undefined
  /** The phone layout: the width at which the tab bar shows. */
  phone: boolean
  /** A lesson has just opened. */
  entering: boolean
  /** A text field has focus, or the on-screen keyboard is open. */
  editing: boolean
  focusInBars: boolean
  /** The lesson is scrolled to its end. */
  atEnd: boolean
  /** The latest scroll and how far it has travelled in that direction. */
  scroll?: { direction: 'up' | 'down', distance: number }
  /** A tap in the reading area, not on a link, control or text selection. */
  tapped?: boolean
}

/** Whether the lesson player's header and footer are shown. */
export function readingChromeShown(input: ReadingChromeInput): boolean {
  // Static chrome everywhere but a text lesson on a phone.
  if (!input.phone || input.lessonType !== 'text') return true
  if (input.entering || input.editing || input.focusInBars || input.atEnd || input.tapped) return true
  if (input.scroll?.direction === 'up') return true
  if (input.scroll?.direction === 'down' && input.scroll.distance > READING_HIDE_THRESHOLD) return false
  return input.shown
}
