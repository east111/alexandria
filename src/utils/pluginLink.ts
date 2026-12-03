import type { PluginCatalogEntry } from '@/types'

/**
 * The catalog entry a `?plugin=<manifest id>` link names, or null. A link
 * (e.g. from the website's plugin index) names a plugin by its manifest id so
 * it keeps working across versions; only built-ins in this build carry one.
 */
export function linkedPlugin(
  entries: readonly PluginCatalogEntry[],
  query: unknown,
): PluginCatalogEntry | null {
  const id = Array.isArray(query) ? query[0] : query
  if (typeof id !== 'string' || id.length === 0) return null
  return entries.find((e) => e.plugin_id === id) ?? null
}
