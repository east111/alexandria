// The author editor: the lesson settings form beside a live preview chart.
//
// mountAuthor(doc, { alex, settings, draw }) fills the form in index.html from
// `settings` (readConfig's shape) and, on every valid edit, sends the whole
// configuration to the host as `author_config`; the host saves it with the
// lesson. An edit that leaves an expression or a range unusable is shown
// under its field and not sent. `draw({ functions, target, x, y })` previews
// the compiled functions and ranges on the chart.

import { compile } from './expr.js'
import { MAX_FUNCTIONS, writeConfig } from './config.js'

const AXES = [
  ['x', 'x_min', 'x_max'],
  ['y', 'y_min', 'y_max'],
]

const capital = (text) => text && text[0].toUpperCase() + text.slice(1)

/** A range field's number: null when empty, NaN when it is not a number. */
function number(text) {
  const value = text.trim().replace(/−/g, '-')
  return value ? Number(value) : null
}

export function mountAuthor(doc, { alex, settings, draw }) {
  const form = doc.getElementById('author')
  const q = (selector) => form.querySelector(selector)
  const fnInputs = [...form.querySelectorAll('[data-fn]')]
  const target = q('#a-target')
  const angleInput = (value) => q(`input[name="a-angle"][value="${value}"]`)
  const boundInput = (name) => q(`[data-bound="${name}"]`)
  let sent = null

  fnInputs.forEach((input, i) => (input.value = settings.functions[i] ?? ''))
  target.value = settings.target
  angleInput(settings.angle).checked = true
  for (const [axis, low, high] of AXES) {
    const range = settings[axis]
    boundInput(low).value = range ? String(range[0]) : ''
    boundInput(high).value = range ? String(range[1]) : ''
  }
  q('#a-lock').checked = settings.modeLock
  form.hidden = false

  function showError(inputs, message) {
    inputs[0].closest('.field').querySelector('.err').textContent = message
    inputs[0].closest('.field').querySelector('.err').hidden = !message
    for (const input of inputs) input.setAttribute('aria-invalid', String(Boolean(message)))
  }

  /** Reads the form, marks what is unusable, previews it and returns the settings, or null. */
  function read() {
    let ok = true
    const angle = angleInput('deg').checked ? 'deg' : 'rad'
    const expression = (input) => {
      const source = input.value.trim()
      const result = source ? compile(source, { angle }) : null
      showError([input], result && !result.ok ? capital(result.error.message) : '')
      if (result && !result.ok) ok = false
      return { source, fn: result?.ok ? result.fn : null }
    }
    const goal = expression(target)
    // A challenge gives the learner one function; the other rows wait unused.
    const shown = goal.source ? 1 : MAX_FUNCTIONS
    fnInputs.forEach((input, i) => {
      input.closest('.field').hidden = i >= shown
      if (i >= shown) showError([input], '')
    })
    const functions = fnInputs.slice(0, shown).map(expression)
    const ranges = {}
    for (const [axis, low, high] of AXES) {
      const inputs = [boundInput(low), boundInput(high)]
      const [min, max] = inputs.map((input) => number(input.value))
      let message = ''
      if (min === null && max === null) ranges[axis] = null
      else if (min === null || max === null) message = 'Give both ends, or leave both empty.'
      else if (!Number.isFinite(min) || !Number.isFinite(max)) message = 'Use numbers.'
      else if (min >= max) message = 'The minimum must be less than the maximum.'
      else ranges[axis] = [min, max]
      showError(inputs, message)
      if (message) {
        ok = false
        ranges[axis] = null
      }
    }
    draw({ functions: functions.map((f) => f.fn), target: goal.fn, x: ranges.x, y: ranges.y })
    if (!ok) return null
    return {
      functions: functions.map((f) => f.source),
      target: goal.source,
      angle,
      x: ranges.x,
      y: ranges.y,
      modeLock: q('#a-lock').checked,
    }
  }

  async function onEdit() {
    const next = read()
    if (!next) return
    const config = writeConfig(next)
    const json = JSON.stringify(config)
    if (json === sent) return
    sent = json
    try {
      await alex.emitEvent('author_config', config)
      q('#a-status').textContent = ''
    } catch (err) {
      sent = null
      q('#a-status').textContent = `The settings could not be kept: ${err?.message ?? err}`
    }
  }
  const onSubmit = (event) => event.preventDefault()

  form.addEventListener('input', onEdit)
  form.addEventListener('change', onEdit)
  form.addEventListener('submit', onSubmit)
  read()

  return {
    destroy() {
      form.removeEventListener('input', onEdit)
      form.removeEventListener('change', onEdit)
      form.removeEventListener('submit', onSubmit)
      form.hidden = true
    },
  }
}
