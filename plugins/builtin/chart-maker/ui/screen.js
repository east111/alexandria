// Chart Maker's Normal and Scientific screens.
//
// mountScreen(document, { alex, createChart }) wires the page in index.html
// to the host bridge (`window.alex`) and a chart (createChart from chart.js).
// Both are passed in so tests can drive the screen with stand-ins.

import { formatTick, ticks, tickStep } from './chart.js'
import { compile } from './expr.js'
import { MAX_FUNCTIONS, readConfig, viewOptions } from './config.js'
import { mountAuthor } from './author.js'

// Keypad layouts. Each key is [label, insert, class]; `insert` is the text
// put in at the cursor, or one of the actions BACK and CLEAR.
const BACK = Symbol('back')
const CLEAR = Symbol('clear')

const NORMAL_KEYS = [
  [
    ['sin', 'sin(', 'fn'],
    ['cos', 'cos(', 'fn'],
    ['tan', 'tan(', 'fn'],
    ['√', '√(', 'fn'],
    ['x', 'x', 'op'],
    ['7', '7'],
    ['8', '8'],
    ['9', '9'],
    ['(', '(', 'mut'],
    [')', ')', 'mut'],
    ['4', '4'],
    ['5', '5'],
    ['6', '6'],
    ['×', '×', 'op'],
    ['÷', '÷', 'op'],
    ['1', '1'],
    ['2', '2'],
    ['3', '3'],
    ['+', '+', 'op'],
    ['−', '−', 'op'],
    ['0', '0'],
    ['.', '.'],
    ['π', 'π', 'fn'],
    ['x²', '^2', 'op'],
    ['⌫', BACK, 'mut'],
  ],
  [
    ['Clear', CLEAR, 'mut'],
    ['xʸ', '^', 'op'],
  ],
]

const SCIENTIFIC_KEYS = [
  [
    ['sin⁻¹', 'asin(', 'fn'],
    ['cos⁻¹', 'acos(', 'fn'],
    ['tan⁻¹', 'atan(', 'fn'],
    ['ln', 'ln(', 'fn'],
    ['log', 'log(', 'fn'],
    ['sin', 'sin(', 'fn'],
    ['cos', 'cos(', 'fn'],
    ['tan', 'tan(', 'fn'],
    ['eˣ', 'e^(', 'fn'],
    ['10ˣ', '10^(', 'fn'],
    ['|x|', 'abs(', 'fn'],
    ['n!', '!', 'fn'],
    ['xʸ', '^', 'op'],
    ['ʸ√x', 'root(', 'fn'],
    ['e', 'e', 'fn'],
    ['x', 'x', 'op'],
    ['7', '7'],
    ['8', '8'],
    ['9', '9'],
    ['÷', '÷', 'op'],
    ['(', '(', 'mut'],
    ['4', '4'],
    ['5', '5'],
    ['6', '6'],
    ['×', '×', 'op'],
    [')', ')', 'mut'],
    ['1', '1'],
    ['2', '2'],
    ['3', '3'],
    ['−', '−', 'op'],
    ['π', 'π', 'fn'],
    ['0', '0'],
    ['.', '.'],
    ['⌫', BACK, 'mut'],
    ['+', '+', 'op'],
  ],
  [['Clear', CLEAR, 'mut']],
]

/**
 * The text and cursor after pressing a key with [start, end) selected.
 * BACK deletes the selection, or the character (or whole `name(`) before the
 * cursor; CLEAR empties the field.
 */
export function press(value, start, end, insert) {
  if (insert === CLEAR) return { value: '', cursor: 0 }
  if (insert === BACK) {
    if (start === end) start = Math.max(0, start - (value.slice(0, start).match(/[a-z]+\($/i)?.[0].length ?? 1))
    return { value: value.slice(0, start) + value.slice(end), cursor: start }
  }
  return { value: value.slice(0, start) + insert + value.slice(end), cursor: start + insert.length }
}

const SUBSCRIPTS = ['₁', '₂', '₃', '₄']

/** The compiled function for `source`, or null when it does not parse. */
function compileOr(source, angle) {
  const result = compile(source, { angle })
  return result.ok ? result.fn : null
}

/** f(x), or NaN where it throws. */
function evaluateAt(fn, x) {
  try {
    return fn(x)
  } catch {
    return NaN
  }
}

/** A value as the table and readout show it: up to three decimals, or — where undefined. */
const formatValue = (value) => (Number.isFinite(value) ? formatTick(value, 0.001) : '—')

/** A view bound as the learner reads it: a few significant figures. */
const formatBound = (value) => String(Number(value.toPrecision(4)))

export function mountScreen(doc, { alex, createChart }) {
  const el = (id) => doc.getElementById(id)
  const app = el('app')
  let mode = 'normal'
  let chart = null
  let functions = ['sin(x)']
  let angle = 'rad'
  // The last source in each row that compiled; its graph stays up while the
  // learner is half-way through an edit.
  let lastGood = []
  let active = 0
  let locked = false
  let saving = false
  let point = null
  let curves = []
  // A challenge's target function, drawn in the last colour slot.
  let target = null
  let authorAngle = 'rad'
  let submitting = false
  // In author mode the settings form replaces the learner's controls.
  let author = null
  const keyActions = new WeakMap()

  /** The functions on screen in this mode; Normal shows only the first. */
  const shownCount = () => (mode === 'scientific' ? functions.length : 1)
  const maxFunctions = () => (target ? 1 : MAX_FUNCTIONS)

  function plot() {
    curves = functions.slice(0, shownCount()).map((source, index) => {
      const line = el('rows').children[index]
      let problem = ''
      let fn = null
      if (source.trim()) {
        const result = compile(source, { angle })
        if (result.ok) {
          lastGood[index] = source
          fn = result.fn
        } else {
          problem = result.error.message
          const previous = lastGood[index] && compile(lastGood[index], { angle })
          if (previous?.ok) fn = previous.fn
        }
      } else lastGood[index] = ''
      if (line) showProblem(line, problem)
      return fn
    })
    chart.setCurves(target ? [curves[0], null, null, target.fn] : curves)
    el('result').textContent = ''
    renderTable()
  }

  const nameOf = (index) => (mode === 'scientific' ? `y${SUBSCRIPTS[index]}` : 'y')

  function renderTable() {
    const table = el('values')
    if (table.hidden || !chart) return
    const { xMin, xMax } = chart.view
    const step = tickStep(xMax - xMin, 6)
    const cell = (tag, text) => make(tag, {}, text)
    table.replaceChildren(
      make('tr', {}, cell('th', 'x'), ...curves.map((_, index) => cell('th', nameOf(index)))),
      ...ticks(xMin, xMax, 6).map((x) =>
        make(
          'tr',
          {},
          cell('td', formatTick(x, step)),
          ...curves.map((fn) => cell('td', fn ? formatValue(evaluateAt(fn, x)) : '')),
        ),
      ),
    )
  }

  function showProblem(line, problem) {
    const message = line.querySelector('.err')
    message.textContent = problem && problem[0].toUpperCase() + problem.slice(1)
    message.hidden = !problem
    line.querySelector('input').setAttribute('aria-invalid', String(Boolean(problem)))
  }

  function make(tag, props = {}, ...children) {
    const node = doc.createElement(tag)
    for (const [name, value] of Object.entries(props)) {
      if (name === 'class') node.className = value
      else if (name.startsWith('data-') || name.startsWith('aria-')) node.setAttribute(name, value)
      else node[name] = value
    }
    node.append(...children)
    return node
  }

  function renderKeys() {
    const layout = mode === 'scientific' ? SCIENTIFIC_KEYS : NORMAL_KEYS
    el('keys').replaceChildren(
      ...layout.map((group) =>
        make(
          'div',
          { class: `pad cols-${group.length < 5 ? group.length : 5}` },
          ...group.map(([label, insert, cls = '']) => {
            const button = make('button', { type: 'button', class: `k ${cls}` }, label)
            keyActions.set(button, insert)
            return button
          }),
        ),
      ),
    )
  }

  // On touch screens the keypad is the keyboard; the system one would cover it.
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

  function renderRows() {
    const scientific = mode === 'scientific'
    el('rows').replaceChildren(
      ...functions.slice(0, shownCount()).map((source, index) => {
        const name = nameOf(index)
        const message = make('p', { class: 'err', id: `err-${index}`, hidden: true })
        const input = make('input', {
          value: source,
          type: 'text',
          inputMode: touch ? 'none' : 'text',
          spellcheck: false,
          autocomplete: 'off',
          autocapitalize: 'off',
          enterKeyHint: 'done',
          'aria-label': `${name} =`,
          'aria-describedby': message.id,
        })
        const row = make(
          'div',
          { class: 'fx' },
          make('span', { class: 'dot', 'aria-hidden': 'true' }),
          make('span', { class: 'lbl', 'aria-hidden': 'true' }, `${name} =`),
          input,
        )
        if (scientific)
          row.append(make('button', { type: 'button', class: 'remove', 'aria-label': `Remove ${name}` }, '✕'))
        return make('div', { class: 'line', 'data-index': index }, row, message)
      }),
    )
    el('add').hidden = !scientific || functions.length >= maxFunctions()
  }

  const inputAt = (index) => el('rows').children[index]?.querySelector('input')

  function setMode(next) {
    mode = next
    app.dataset.mode = mode
    for (const button of el('modes').querySelectorAll('[data-mode]'))
      button.setAttribute('aria-selected', String(button.dataset.mode === mode))
    el('options').hidden = mode !== 'scientific'
    renderRows()
    renderKeys()
    renderStatus()
  }

  el('rows').addEventListener('input', (event) => {
    const row = event.target.closest('.line')
    if (!row) return
    functions[Number(row.dataset.index)] = event.target.value
    plot()
  })

  el('rows').addEventListener('click', (event) => {
    const button = event.target.closest('.remove')
    if (!button) return
    const index = Number(button.closest('.line').dataset.index)
    if (functions.length === 1) {
      functions = ['']
      lastGood = []
    } else {
      functions.splice(index, 1)
      lastGood.splice(index, 1)
    }
    active = Math.min(active, functions.length - 1)
    renderRows()
    plot()
  })

  el('add').addEventListener('click', () => {
    if (functions.length >= maxFunctions()) return
    functions.push('')
    active = functions.length - 1
    renderRows()
    plot()
    inputAt(active).focus()
  })

  el('rows').addEventListener('focusin', (event) => {
    const row = event.target.closest('.line')
    if (row) active = Number(row.dataset.index)
  })

  // Keys must not take focus from the field, or the cursor would be lost.
  el('keys').addEventListener('mousedown', (event) => event.preventDefault())
  function pressKey(insert) {
    const index = Math.min(active, shownCount() - 1)
    const input = inputAt(index)
    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? start
    const next = press(input.value, start, end, insert)
    input.value = next.value
    input.setSelectionRange(next.cursor, next.cursor)
    functions[index] = next.value
    plot()
    return input
  }

  el('keys').addEventListener('click', (event) => {
    const button = event.target.closest('button')
    if (button && keyActions.has(button)) pressKey(keyActions.get(button))
  })

  // Typing goes to the function even when the chart or a button has focus.
  function onKey(event) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.target.closest?.('input, textarea, select')) return
    const insert = event.key === 'Backspace' ? BACK : event.key.length === 1 && event.key !== ' ' ? event.key : null
    if (insert === null || !chart || author) return
    event.preventDefault()
    pressKey(insert).focus()
  }
  doc.addEventListener('keydown', onKey)

  function renderStatus() {
    const parts = []
    if (mode === 'scientific' || angle === 'deg') parts.push(angle === 'deg' ? 'DEG' : 'RAD')
    if (point && point.index < shownCount())
      parts.push(`x = ${formatValue(point.x)}`, `${nameOf(point.index)} = ${formatValue(point.y)}`)
    // Each part stays on one line, so a narrow screen wraps between them.
    el('status').replaceChildren(
      ...parts.flatMap((part, i) => [...(i ? [' · '] : []), make('span', {}, part)]),
    )
  }

  function setAngle(next) {
    angle = next
    if (target) target = { source: target.source, fn: compileOr(target.source, angle) }
    for (const chip of el('options').querySelectorAll('[data-angle]'))
      chip.setAttribute('aria-pressed', String(chip.dataset.angle === angle))
    renderStatus()
  }

  el('options').addEventListener('click', (event) => {
    const chip = event.target.closest('.chip')
    if (!chip) return
    if (chip.dataset.angle) {
      if (chip.dataset.angle === angle) return
      setAngle(chip.dataset.angle)
      plot()
      save()
    } else if (chip.dataset.panel) {
      const panel = el(chip.getAttribute('aria-controls'))
      const open = panel.hidden
      panel.hidden = !open
      chip.setAttribute('aria-expanded', String(open))
      syncView()
    }
  })

  // Range fields and the table follow the chart as it moves; a range field
  // being typed in is left alone.
  function syncView() {
    renderTable()
    if (!chart || el('ranges').hidden) return
    const view = chart.view
    for (const input of el('ranges').querySelectorAll('input')) {
      if (input === doc.activeElement) continue
      input.value = formatBound(view[input.dataset.range])
      input.removeAttribute('aria-invalid')
    }
  }

  el('ranges').addEventListener('change', (event) => {
    const input = event.target.closest('input')
    if (!input) return
    const value = Number(input.value.replace('−', '-'))
    const next = { ...chart.view, [input.dataset.range]: value }
    const ok = Number.isFinite(value) && next.xMin < next.xMax && next.yMin < next.yMax
    input.setAttribute('aria-invalid', String(!ok))
    if (ok) chart.setView(next)
  })

  el('submit').addEventListener('click', async () => {
    const result = el('result')
    const expression = functions[0]
    if (!target || submitting) return
    if (!expression.trim() || !compile(expression, { angle }).ok) {
      result.textContent = 'Finish your function first.'
      return
    }
    submitting = true
    el('submit').disabled = true
    result.textContent = 'Checking…'
    try {
      // The grader takes the angle unit and range from the lesson, not the learner.
      const response = await alex.submit({ expression }, { activity: 'match_graph' })
      const score = typeof response?.score === 'number' ? response.score : null
      result.textContent =
        score === null
          ? 'Submitted.'
          : score >= 1
            ? 'It matches the target graph.'
            : 'Not yet. Compare your graph with the target.'
    } catch {
      result.textContent = 'Could not check your function. Try again.'
    } finally {
      submitting = false
      el('submit').disabled = false
    }
  })

  el('reset').addEventListener('click', () => {
    chart?.reset()
    syncView()
  })

  const later = (fn) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : setTimeout(fn))
  for (const type of ['pointerup', 'wheel']) el('chart').addEventListener(type, () => later(syncView))

  function save() {
    if (saving) alex.persistState({ mode, angle })
  }

  el('modes').addEventListener('click', (event) => {
    const button = event.target.closest('[data-mode]')
    if (!button || locked || button.dataset.mode === mode) return
    setMode(button.dataset.mode)
    plot()
    save()
  })

  alex.onHost(({ type, payload }) => {
    if (type !== 'init') return
    chart?.destroy()
    chart = null
    author?.destroy()
    author = null
    const config = readConfig(payload?.content)
    // The settings form replaces the learner's header and controls.
    el('side').hidden = app.querySelector('.top').hidden = payload?.mode === 'author'
    if (payload?.mode === 'author') {
      openAuthor(config)
      return
    }
    const starting = config.functions
    functions = starting.length ? [...starting] : ['sin(x)']
    lastGood = []
    active = 0
    const saved = payload?.state && typeof payload.state === 'object' ? payload.state : {}
    locked = config.modeLock
    // Learners' choices are kept; an author previewing or a reviewer is not a learner.
    saving = !payload?.mode || payload.mode === 'learn'
    el('modes').hidden = locked
    authorAngle = config.angle
    target = config.target ? { source: config.target } : null
    if (target) functions = starting.length ? [...starting] : ['']
    // A challenge is graded in the author's unit, so the learner cannot change it.
    el('task').hidden = el('check').hidden = !target
    for (const chip of el('options').querySelectorAll('[data-angle]')) chip.hidden = Boolean(target)
    const learnerAngle = !target && (saved.angle === 'deg' || saved.angle === 'rad') ? saved.angle : null
    setAngle(learnerAngle ?? authorAngle)
    const options = viewOptions(config)
    point = null
    options.onPoint = (next) => {
      point = next
      renderStatus()
    }
    chart = createChart(el('chart'), options)
    setMode(locked ? 'normal' : saved.mode === 'scientific' ? 'scientific' : 'normal')
    plot()
  })
  /** The settings form, with the chart previewing its functions, target and ranges. */
  function openAuthor(config) {
    el('modes').hidden = true
    locked = true
    saving = false
    let framed = null
    author = mountAuthor(doc, {
      alex,
      settings: config,
      draw({ functions: shown, target: goal, x, y }) {
        const ranges = JSON.stringify([x, y])
        if (ranges !== framed) {
          chart?.destroy()
          chart = createChart(el('chart'), viewOptions({ x, y }))
          framed = ranges
        }
        chart.setCurves(goal ? [shown[0] ?? null, null, null, goal] : shown)
      },
    })
  }

  alex.ready([])

  return {
    destroy() {
      doc.removeEventListener('keydown', onKey)
      author?.destroy()
      chart?.destroy()
    },
  }
}
