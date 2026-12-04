// The shell: opens the lesson's model on the stage and hands the panel to the
// learner or the instructor. Everything about a lesson lives in `ctx`.
import { h, perFrame } from './ui.js'
import { normalize } from './quiz.js'
import { createViewer } from './viewer.js'
import { loadModel } from './models/index.js'
import { learner } from './learn.js'
import { author } from './author.js'

const el = (id) => document.getElementById(id)
const veil = (message) => {
  el('veil').textContent = message ?? ''
  el('veil').hidden = !message
}

let viewer = null
try {
  // The mode switch and the tool row each cover about this much of the stage.
  viewer = createViewer(el('stage'), { pad: 50 })
} catch {
  veil('This device cannot show 3D models.')
}

const SOLID = 0,
  GHOST = 1,
  HIDDEN = 2

const ctx = {
  viewer,
  panel: el('panel'),
  hud: el('hud'),
  lesson: normalize(null),
  model: null,
  /** Current value of each of the model's sliders and switches, by id. */
  values: {},
  /** Part id → SOLID | GHOST | HIDDEN. */
  vis: new Map(),
  /** True once a challenge has rebuilt the model's own geometry. */
  rebuilt: false,
  /** Index of the animation clip that is playing, if any. */
  playing: null,
  /** What "Reset view" restores besides the camera; set by the active mode. */
  onReset: null,

  name: (id) => ctx.lesson.parts[id]?.name || viewer.part(id)?.name || id,
  note: (id) => ctx.lesson.parts[id]?.note || viewer.part(id)?.note || '',

  /** Load the lesson's model, or clear the stage when it has none. */
  async open() {
    ctx.model = null
    ctx.rebuilt = false
    ctx.playing = null
    const setting = ctx.lesson.model
    if (!setting) return null
    veil(null)
    // A large model file takes a moment to parse; the host shows its
    // progress card over the stage meanwhile.
    void window.alex?.progress?.({ title: 'Loading the 3D model' })
    try {
      const model = await loadModel(setting)
      if (ctx.lesson.model !== setting) return null
      if (!model?.parts.length) throw Error('The file has no surfaces to show.')
      viewer.load(model)
      ctx.model = model
      ctx.values = {}
      for (const input of [...model.controls, ...model.toggles])
        ctx.values[input.id] = input.value
      ctx.home()
      veil(null)
      return model
    } catch (err) {
      veil(err.message || 'This model could not be opened.')
      throw err
    } finally {
      void window.alex?.progress?.(null)
    }
  },

  /** Set sliders and switches: each to its override, the rest to the model's default. */
  apply(overrides = {}) {
    const { model } = ctx
    viewer.mutate(() => {
      for (const input of [...model.controls, ...model.toggles]) {
        const value = overrides[input.id] ?? input.value
        if (value === ctx.values[input.id]) continue
        ctx.values[input.id] = value
        input.apply(value)
      }
    })
  },
  set(id, value) {
    ctx.apply({ ...ctx.values, [id]: value })
  },

  /** Show a view: `{ hide, ghost }` lists of part ids; everything else is solid. */
  show(view = {}) {
    ctx.vis.clear()
    for (const id of view.ghost ?? []) ctx.vis.set(id, GHOST)
    for (const id of view.hide ?? []) ctx.vis.set(id, HIDDEN)
    viewer.show(view)
  },
  setVis(ids, state) {
    for (const id of ids) ctx.vis.set(id, state)
    viewer.show(ctx.view())
  },
  view() {
    const of = (state) =>
      [...ctx.vis].filter(([, s]) => s === state).map(([id]) => id)
    return { hide: of(HIDDEN), ghost: of(GHOST) }
  },
  /** Parts shown solid: what a challenge's opening shot should frame. */
  solid: () =>
    ctx.model.parts.map((p) => p.id).filter((id) => !ctx.vis.get(id)),
  /** The model put back together, as it first appeared. */
  home() {
    viewer.settle()
    viewer.mark(null, null)
    viewer.tag(null)
    ctx.show(ctx.model.view)
    ctx.apply()
    tools.sync()
  },
}

// ---------- stage tools: gestures move the camera, so these stay few ----------
const tools = (() => {
  if (!viewer) return { sync() {}, allowExplode() {} }
  const spin = h(
    'button',
    {
      class: 'tool glass',
      type: 'button',
      'aria-pressed': 'false',
      onclick() {
        viewer.spin(!viewer.spinning)
        tools.sync()
      },
    },
    'Spin',
  )
  const range = h('input', {
    type: 'range',
    min: 0,
    max: 1,
    step: 0.01,
    value: 0,
    'aria-label': 'Explode',
    oninput: perFrame(() => viewer.explode(+range.value)),
  })
  const explode = h('label', { class: 'tool glass grow' }, 'Explode', range)
  const reset = h(
    'button',
    {
      class: 'tool glass',
      type: 'button',
      onclick() {
        ctx.onReset?.()
        viewer.reset(ctx.model && ctx.solid())
        tools.sync()
      },
    },
    'Reset view',
  )
  el('tools').append(reset, spin, explode)
  return {
    sync() {
      spin.setAttribute('aria-pressed', String(viewer.spinning))
      range.value = viewer.exploded
      el('tools').hidden = !ctx.model
    },
    /** Exploding fights with challenges that move parts themselves. */
    allowExplode(on) {
      explode.hidden = !on || (ctx.model?.parts.length ?? 0) < 2
    },
  }
})()
ctx.tools = tools

// ---------- modes ----------
let active = null
const stop = () => {
  active?.dispose()
  active = null
  ctx.onReset = null
  ctx.hud.replaceChildren()
  ctx.panel.replaceChildren()
  if (viewer) viewer.on.pick = viewer.on.place = viewer.on.grab = () => {}
}

function learn(saved, preview) {
  stop()
  active = learner(ctx, {
    saved,
    preview,
    save: (blob) => !preview && window.alex.persistState(blob),
    complete: (score) => !preview && window.alex.complete(1, score),
  })
}

function edit(tab) {
  stop()
  active = author(ctx, {
    tab,
    async preview(from) {
      // The learner sees what was saved, so preview exactly that.
      const draft = ctx.lesson
      ctx.lesson = normalize(JSON.parse(JSON.stringify(draft)))
      ctx.lesson.model = draft.model
      learn(null, async () => {
        ctx.lesson = draft
        if (ctx.rebuilt) await ctx.open()
        else ctx.home()
        edit(from)
      })
    },
  })
}

let boot = 0
window.alex.onHost(async ({ type, payload }) => {
  if (type !== 'init' || !viewer) return
  const id = ++boot
  stop()
  ctx.lesson = normalize(payload.content)
  const authoring = payload.mode === 'author'
  try {
    await ctx.open()
  } catch {
    if (!authoring) return
  }
  if (id !== boot) return
  if (!ctx.model && !authoring)
    return veil('This lesson does not have a model yet.')
  if (!ctx.model) veil('Choose a model to begin.')
  tools.sync()
  if (authoring) edit()
  else learn(payload.state)
})
window.alex.ready([])
