// Panel controls for how the model is shown: layers, sliders, switches and
// animation clips. Learners use them to explore; instructors use the same
// ones to set the view a challenge starts from.
import { h, toggle, perFrame } from './ui.js'

const STATES = ['Show', 'Fade', 'Hide']

/** The groups worth a layer row: the model's own pick, or every group. */
export const layersOf = (model) =>
  model.groups.filter((g) => !model.layers || model.layers.includes(g.id))

/** One row per group with a show / fade / hide switch. `changed` runs after each tap. */
export function layers(ctx, changed) {
  const groups = layersOf(ctx.model)
  if (!groups.length) return null
  return h(
    'div',
    { class: 'layers' },
    groups.map((group) => {
      const states = new Set(group.parts.map((id) => ctx.vis.get(id) ?? 0))
      const now = states.size === 1 ? [...states][0] : -1
      return h(
        'div',
        { class: 'layer' },
        h(
          'span',
          { class: 'tri', role: 'group', 'aria-label': group.name },
          STATES.map((label, state) =>
            h('button', {
              type: 'button',
              title: label,
              'aria-label': label,
              'aria-pressed': String(now === state),
              onclick() {
                ctx.setVis(group.parts, state)
                changed()
              },
            }),
          ),
        ),
        group.name,
        h('small', {}, String(group.parts.length)),
      )
    }),
  )
}

/** Sliders, switches and clips the model offers, or null when it has none. */
export function shape(ctx, changed = () => {}) {
  const { model, viewer } = ctx
  const clips = viewer.clips
  if (!model.controls.length && !model.toggles.length && !clips.length)
    return null
  const slide = perFrame((id, value) => {
    ctx.set(id, value)
    changed()
  })
  return h(
    'div',
    { class: 'shape', style: 'display:flex;flex-direction:column;gap:10px' },
    model.controls.map((control) =>
      h(
        'label',
        { class: 'slider', title: control.hint },
        control.label,
        h('input', {
          type: 'range',
          min: 0,
          max: 1,
          step: 0.01,
          value: ctx.values[control.id],
          oninput: (event) => slide(control.id, +event.target.value),
        }),
      ),
    ),
    (model.toggles.length > 0 || clips.length > 0) &&
      h(
        'div',
        { class: 'row' },
        model.toggles.map((item) =>
          toggle(item.label, ctx.values[item.id], (on) => {
            ctx.set(item.id, on)
            changed(true)
          }),
        ),
        clips.map((name, index) =>
          toggle(name, ctx.playing === index, (on) => {
            ctx.playing = on ? index : null
            viewer.play(ctx.playing)
            changed(true)
          }),
        ),
      ),
  )
}
