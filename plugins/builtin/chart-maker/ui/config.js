// The lesson configuration an author saves, and the settings the screens use.
//
// Stored shape (every field optional; the grader reads the same names):
//   functions   starting expressions, up to four (one in a challenge)
//   x_min/x_max the x range: the chart's view, and the range a challenge is graded across
//   y_min/y_max the y range of the chart's view
//   angle       'rad' or 'deg'; a challenge is graded in this unit
//   mode_lock   'normal' keeps the learner in Normal mode
//   target      the challenge's target expression; absent in an explorer

import { DEFAULT_X_RANGE } from './chart.js'

export const MAX_FUNCTIONS = 4

/** [min, max] when both are finite numbers and min < max, else null. */
function bounds(min, max) {
  if (typeof min !== 'number' || typeof max !== 'number') return null
  return Number.isFinite(min) && Number.isFinite(max) && min < max ? [min, max] : null
}

/** Settings from a stored configuration; anything unusable falls back to its default. */
export function readConfig(content) {
  const c = content && typeof content === 'object' && !Array.isArray(content) ? content : {}
  const target = typeof c.target === 'string' ? c.target.trim() : ''
  const functions = (Array.isArray(c.functions) ? c.functions : [])
    .filter((f) => typeof f === 'string' && f.trim())
    .slice(0, target ? 1 : MAX_FUNCTIONS)
  return {
    functions,
    x: bounds(c.x_min, c.x_max),
    y: bounds(c.y_min, c.y_max),
    angle: c.angle === 'deg' ? 'deg' : 'rad',
    modeLock: c.mode_lock === 'normal',
    target,
  }
}

/** The configuration to store for `settings`, with only the fields that are set. */
export function writeConfig(settings) {
  const target = settings.target.trim()
  const functions = settings.functions
    .map((f) => f.trim())
    .filter(Boolean)
    .slice(0, target ? 1 : MAX_FUNCTIONS)
  const config = {}
  if (functions.length) config.functions = functions
  if (settings.x) [config.x_min, config.x_max] = settings.x
  if (settings.y) [config.y_min, config.y_max] = settings.y
  config.angle = settings.angle
  if (settings.modeLock) config.mode_lock = 'normal'
  if (target) config.target = target
  return config
}

/**
 * Chart options for the settings' ranges: a fixed view when y is set (x then
 * defaults to the chart's usual range), or the x range to frame across.
 */
export function viewOptions({ x, y }) {
  if (y) {
    const [xMin, xMax] = x ?? [DEFAULT_X_RANGE.xMin, DEFAULT_X_RANGE.xMax]
    return { view: { xMin, xMax, yMin: y[0], yMax: y[1] } }
  }
  return x ? { xRange: { xMin: x[0], xMax: x[1] } } : {}
}
