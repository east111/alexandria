/**
 * Download failures the backend marks for the UI (see `download_error` in
 * `src-tauri/src/commands/plugins.rs`). Anything else is an ordinary error.
 */
export type DownloadError =
  | { kind: 'need-space'; needed: number }
  | { kind: 'unavailable' }

const NEED_SPACE = 'plugin-download:need-space:'
const UNAVAILABLE = 'plugin-download:unavailable:'

/** The marked download failure in `error`, or `null`. */
export function parseDownloadError(error: unknown): DownloadError | null {
  const text = String(error)
  const space = text.indexOf(NEED_SPACE)
  if (space >= 0) {
    const needed = Number.parseInt(text.slice(space + NEED_SPACE.length), 10)
    return { kind: 'need-space', needed: Number.isFinite(needed) ? needed : 0 }
  }
  if (text.includes(UNAVAILABLE)) return { kind: 'unavailable' }
  return null
}
