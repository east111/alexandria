/**
 * What a plugin asks the host to show while it sets up (`alex.progress`).
 * Plugin input is untrusted: text is trimmed and capped, numbers clamped,
 * and anything without a title clears the card.
 */
export interface PluginProgress {
  title: string
  detail: string | null
  /** 0–1 when the plugin knows how far it is. */
  fraction: number | null
  /** 0-based running step, with `steps` in all. */
  step: number | null
  steps: number | null
}

const text = (value: unknown, max: number): string | null => {
  if (typeof value !== 'string') return null
  const trimmed = value.trim().replace(/\s+/g, ' ')
  if (!trimmed) return null
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed
}
const finite = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

export function parsePluginProgress(payload: unknown): PluginProgress | null {
  if (!payload || typeof payload !== 'object') return null
  const p = payload as Record<string, unknown>
  const title = text(p.title, 80)
  if (!title) return null
  const fraction = finite(p.fraction)
  const steps = finite(p.steps)
  const step = finite(p.step)
  const stepCount = steps !== null && steps >= 2 ? Math.min(12, Math.floor(steps)) : null
  return {
    title,
    detail: text(p.detail, 160),
    fraction: fraction === null ? null : Math.min(1, Math.max(0, fraction)),
    steps: stepCount,
    step: stepCount === null || step === null ? null : Math.min(stepCount - 1, Math.max(0, Math.floor(step))),
  }
}
