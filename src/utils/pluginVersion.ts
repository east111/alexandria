import type { InstalledPlugin } from '@/types'

/** `MAJOR.MINOR.PATCH` as numbers; anything after a `-` or `+` is ignored.
 *  `null` when the version is not of that shape. */
function parts(version: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim())
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

/** Order two plugin versions; unparseable versions sort first. */
export function compareVersions(a: string, b: string): number {
  const pa = parts(a)
  const pb = parts(b)
  if (!pa || !pb) return pa ? 1 : pb ? -1 : 0
  return pa[0] - pb[0] || pa[1] - pb[1] || pa[2] - pb[2]
}

/** One entry per plugin (manifest id): its newest installed version. A
 *  lesson names a plugin, not one of its versions, so pickers list plugins. */
export function newestPerPlugin(installed: InstalledPlugin[]): InstalledPlugin[] {
  const newest = new Map<string, InstalledPlugin>()
  for (const p of installed) {
    const seen = newest.get(p.plugin_id)
    if (!seen || compareVersions(p.version, seen.version) > 0) newest.set(p.plugin_id, p)
  }
  return [...newest.values()]
}
