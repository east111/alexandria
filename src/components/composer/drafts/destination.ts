import type { DraftKind, StudioConnection } from '@/types'

type Translate = (key: string, values?: Record<string, unknown>) => string

/**
 * Where a draft request goes, in the author's words: the connection's name,
 * whether it is on this device, the author's network or hosted, and the
 * host it reaches, plus what leaves the device. Shown before anything is sent.
 */
export function draftDestination(
  connection: Pick<StudioConnection, 'name' | 'location' | 'endpoint'>,
  t: Translate,
  kind: DraftKind = 'summary',
): string {
  let host = connection.endpoint
  try { host = new URL(connection.endpoint).host } catch { /* shown as typed */ }
  const location = t(`instructor.studio.drafts.location.${connection.location}`)
  const key = kind === 'hint_ladder'
    ? 'instructor.studio.drafts.sendsQuestionTo'
    : kind === 'image_description' ? 'instructor.studio.drafts.imageSendsTo' : 'instructor.studio.drafts.sendsTo'
  return t(key, { name: connection.name, location, host })
}
