// The learner's side: explore the model freely, then work through the
// instructor's challenges for up to three stars each.
import { h, plural } from './ui.js'
import {
  TYPES,
  playable,
  gradeSelection,
  stars,
  total,
  complement,
  choices,
} from './quiz.js'
import { layers, shape } from './view.js'

const SOLID = 0,
  GHOST = 1,
  HIDDEN = 2
const FALLBACK = {
  find: 'Find the part.',
  select: 'Select every part that belongs.',
  name: 'What is the glowing part called?',
  order: 'Tap the parts in the right order.',
  assemble: 'Put the parts back where they belong.',
  pair: 'Build the missing strand, one base at a time.',
}
const VERDICT = [
  'Answer shown',
  'Got there in the end',
  'One or two slips or hints',
  'First try, no hints',
]
const BASES = {
  A: 'adenine',
  T: 'thymine',
  G: 'guanine',
  C: 'cytosine',
  U: 'uracil',
}
const starsEl = (n) =>
  h(
    'span',
    { class: 'stars', role: 'img', 'aria-label': plural(n, 'star') + ' of 3' },
    '★'.repeat(n),
    h('s', {}, '★'.repeat(3 - n)),
  )
const button = (label, onclick, cls = 'btn sm', extra) =>
  h('button', { class: cls, type: 'button', onclick, ...extra }, label)

/**
 * Take over the panel for a learner. `preview` is set when an instructor is
 * trying the lesson: it is the way back to the editor, and nothing is saved.
 */
export function learner(ctx, { saved, preview, save, complete }) {
  const { viewer, panel, hud, lesson } = ctx
  const list = playable(lesson.challenges, viewer.has, !!ctx.model.pairing)
  const kept = saved?.count === list.length ? saved.results : []
  const results = list.map((_, i) =>
    [0, 1, 2, 3].includes(kept?.[i]) ? kept[i] : null,
  )
  let finished = saved?.finished === true
  let mode = 'explore',
    at = 0,
    run = null,
    selected = null,
    busy = false,
    gone = false

  const done = () => results.filter((r) => r !== null).length
  const nextOpen = (from) => {
    for (let k = 0; k < list.length; k++) {
      const i = (from + k) % list.length
      if (results[i] === null) return i
    }
    return -1
  }
  const persist = () =>
    save({ v: 1, count: list.length, results, finished })
  /** A model that a challenge took apart is loaded afresh before anything else uses it. */
  async function restore() {
    if (ctx.rebuilt) await ctx.open()
  }
  /** Run a mode change once at a time; taps during a model reload are dropped. */
  const go = (change) => async () => {
    if (busy) return
    busy = true
    try {
      await restore()
      if (!gone) change()
    } finally {
      busy = false
    }
  }

  // ---------- explore ----------
  const explore = go(() => {
    mode = 'explore'
    run = selected = null
    viewer.spin(false)
    ctx.home()
    ctx.tools.allowExplode(true)
    ctx.onReset = () => {
      selected = null
      ctx.home()
      render()
    }
    viewer.on.pick = (id) => {
      if (selected) viewer.mark([selected], null)
      selected = id === selected ? null : id
      if (selected) viewer.mark([selected], 'selected')
      viewer.tag(selected, selected && ctx.name(selected))
      render()
    }
    viewer.on.place = () => {}
    render()
  })

  function exploreView() {
    const { model } = ctx
    const part = selected
    const state = ctx.vis.get(part) ?? SOLID
    const card = part
      ? h(
          'div',
          { class: 'card' },
          h(
            'h3',
            {},
            ctx.name(part),
            model.groups
              .filter((g) => g.parts.includes(part))
              .slice(0, 2)
              .map((g) => h('span', { class: 'kind' }, g.name)),
          ),
          ctx.note(part) && h('p', {}, ctx.note(part)),
          model.parts.length > 1 &&
            h(
              'div',
              { class: 'row', style: 'margin-top:10px' },
              button('Isolate', () => {
                ctx.setVis(
                  model.parts
                    .map((p) => p.id)
                    .filter((id) => ctx.vis.get(id) !== HIDDEN),
                  GHOST,
                )
                ctx.setVis([part], SOLID)
                viewer.frame([part])
                render()
              }),
              button(state === GHOST ? 'Unfade' : 'Fade', () => {
                ctx.setVis([part], state === GHOST ? SOLID : GHOST)
                render()
              }),
              button('Hide', () => {
                ctx.setVis([part], HIDDEN)
                viewer.mark([part], null)
                viewer.tag(null)
                selected = null
                render()
              }),
            ),
        )
      : h(
          'div',
          { class: 'card' },
          h('h3', {}, 'Tap any part'),
          h('p', {}, 'Each one explains itself.'),
        )
    const shapes = shape(ctx, (redraw) => redraw && render())
    const rows = layers(ctx, render)
    let cta
    if (!list.length)
      cta = button(
        finished ? 'Marked as explored' : 'Done exploring',
        () => {
          finished = true
          persist()
          complete()
          render()
        },
        'btn primary big',
        { disabled: finished },
      )
    else if (done() === list.length)
      cta = button('See results', showResults, 'btn primary big')
    else
      cta = button(
        done()
          ? `Continue · ${done()} of ${list.length} done`
          : `Start challenges · ${list.length}`,
        () => start(nextOpen(at))(),
        'btn primary big',
      )
    return [
      h(
        'div',
        { class: 'scroll' },
        h(
          'header',
          {},
          h('h2', {}, model.title),
          h(
            'p',
            { class: 'sub' },
            lesson.intro ||
              `${plural(model.parts.length, 'part')}. Drag to turn, pinch or scroll to zoom, tap a part to learn about it.`,
          ),
        ),
        card,
        shapes && [h('div', { class: 'label' }, 'Controls'), shapes],
        model.legend &&
          h(
            'div',
            { class: 'legend' },
            model.legend.map(({ label, colour }) =>
              h(
                'span',
                {},
                h('span', {
                  class: 'dot',
                  style: `background:#${colour.toString(16).padStart(6, '0')}`,
                }),
                label,
              ),
            ),
          ),
        rows && [h('div', { class: 'label' }, 'Layers'), rows],
        model.credit && h('p', { class: 'fine' }, model.credit),
      ),
      h('div', { class: 'foot' }, cta),
    ]
  }

  // ---------- challenges ----------
  const win = (text) => {
    run.done = true
    run.say = ['good', list[at].explain || text]
    run.earned = stars(run)
    results[at] = Math.max(results[at] ?? 0, run.earned)
    persist()
    if (done() === list.length) complete(total(results, list.length))
    render()
  }
  const slip = (text) => {
    run.mistakes++
    run.say = ['bad', text]
    render()
  }
  const nudge = (text) => {
    run.hints++
    run.say = ['warn', text]
    render()
  }

  /** How each kind of challenge reacts to the learner. `c` is the challenge. */
  const kinds = {
    find: (c) => ({
      pick(id) {
        if (c.answer.includes(id)) {
          viewer.mark([id], 'correct')
          viewer.tag(id, ctx.name(id))
          win(ctx.note(id) || `Found it: ${ctx.name(id)}.`)
        } else {
          viewer.flash([id], 'wrong')
          slip(`Not that one (${ctx.name(id)}). Keep looking.`)
        }
      },
      hint() {
        if (run.hints) viewer.flash(c.answer.slice(0, 1), 'hint')
        else viewer.frame(c.answer)
        nudge(run.hints ? 'It just lit up.' : 'Warmer. It is in view now.')
      },
      show() {
        viewer.mark(c.answer, 'correct')
        viewer.tag(c.answer[0], ctx.name(c.answer[0]))
        viewer.frame(c.answer)
      },
      body: () =>
        !run.done && h('p', { class: 'sub' }, 'Tap the part on the model.'),
    }),

    select: (c) => {
      const chosen = new Set()
      const drop = (ids) => {
        for (const id of ids) chosen.delete(id)
        viewer.mark(ids, null)
      }
      return {
        pick(id) {
          if (chosen.has(id)) drop([id])
          else {
            chosen.add(id)
            viewer.mark([id], 'selected')
          }
          run.say = null
          render()
        },
        check() {
          const picked = [...chosen]
          const grade = gradeSelection(picked, c.answer)
          if (grade.exact) {
            viewer.mark(picked, 'correct')
            return win(`All ${plural(c.answer.length, 'part')} found.`)
          }
          const extras = picked.filter((id) => !c.answer.includes(id))
          for (const id of extras) chosen.delete(id)
          viewer.flash(extras, 'wrong', () => viewer.mark(extras, null))
          const missing = `${grade.missing} more ${grade.missing === 1 ? 'is' : 'are'} missing`
          slip(
            !grade.extra
              ? `Close. All ${grade.correct} belong, and ${missing}.`
              : grade.missing
                ? `${plural(grade.extra, 'part')} did not belong, and ${missing}.`
                : `${plural(grade.extra, 'part')} did not belong. The rest are right: check again.`,
          )
        },
        hint() {
          const missing = c.answer.find((id) => !chosen.has(id))
          if (missing) viewer.flash([missing], 'hint')
          nudge(
            missing
              ? 'One you are missing just lit up.'
              : 'Nothing is missing. Something you picked does not belong.',
          )
        },
        show() {
          drop([...chosen])
          viewer.mark(c.answer, 'correct')
        },
        body() {
          if (run.done) return null
          if (!chosen.size)
            return h(
              'p',
              { class: 'sub' },
              'Tap parts on the model to select them. Tap again to remove one.',
            )
          const byName = new Map()
          for (const id of chosen) {
            const name = ctx.name(id)
            byName.set(name, [...(byName.get(name) ?? []), id])
          }
          return h(
            'div',
            { class: 'chips' },
            [...byName].map(([name, ids]) =>
              h(
                'button',
                {
                  class: 'chip sel',
                  type: 'button',
                  'aria-label': 'Remove ' + name,
                  onclick() {
                    drop([ids.at(-1)])
                    render()
                  },
                },
                name,
                ids.length > 1 && h('b', {}, '×' + ids.length),
                h('i', {}, '✕'),
              ),
            ),
          )
        },
        primary: () =>
          button(
            run.mistakes ? 'Check again' : 'Check answer',
            () => kind.check(),
            'btn primary big',
            { disabled: !chosen.size },
          ),
      }
    },

    name: (c) => {
      const right = ctx.name(c.part)
      const others = new Set(
        ctx.model.parts.filter((p) => p.id !== c.part).map((p) => ctx.name(p.id)),
      )
      const options = choices(right, c.choices, [...others], at)
      const out = new Set()
      viewer.mark([c.part], 'hint')
      return {
        choose(label) {
          if (label !== right) {
            out.add(label)
            return slip(`Not ${label}.`)
          }
          kind.show()
          win(ctx.note(c.part) || `Yes: ${right}.`)
        },
        hint() {
          const wrong = options.filter((o) => o !== right && !out.has(o))
          if (wrong.length < 2) {
            run.say = ['warn', 'Only two names are left.']
            return render()
          }
          out.add(wrong[0])
          nudge('One wrong name is crossed out.')
        },
        show() {
          viewer.mark([c.part], 'correct')
          viewer.tag(c.part, right)
        },
        body: () =>
          h(
            'div',
            { class: 'choices' },
            options.map((label) =>
              h(
                'button',
                {
                  class:
                    'choice' +
                    (out.has(label) ? ' bad' : '') +
                    (run.done && label === right ? ' ok' : ''),
                  type: 'button',
                  disabled: run.done || out.has(label),
                  onclick: () => kind.choose(label),
                },
                label,
              ),
            ),
          ),
      }
    },

    order: (c) => {
      let next = 0
      return {
        pick(id) {
          const position = c.answer.indexOf(id)
          if (position === next) {
            viewer.mark([id], 'correct')
            viewer.tag(id, ctx.name(id))
            next++
            run.say = null
            if (next === c.answer.length)
              win('That is the whole sequence, in order.')
            else render()
          } else if (position < 0 || position > next) {
            viewer.flash([id], 'wrong')
            slip(
              position < 0
                ? `Not part of the sequence (${ctx.name(id)}).`
                : `Not yet (${ctx.name(id)}). Something comes first.`,
            )
          }
        },
        hint() {
          viewer.flash([c.answer[next]], 'hint')
          nudge('The next one just lit up.')
        },
        show() {
          viewer.mark(c.answer, 'correct')
          next = c.answer.length
        },
        body: () =>
          h(
            'div',
            { class: 'order' },
            c.answer
              .slice(0, next)
              .map((id, i) =>
                h(
                  'span',
                  { class: 'slot ok' },
                  h('b', {}, String(i + 1)),
                  ctx.name(id),
                ),
              ),
            next < c.answer.length &&
              h(
                'span',
                { class: 'slot todo' },
                h('b', {}, String(next + 1)),
                `Tap the ${next ? 'next' : 'first'} part · ${c.answer.length - next} to go`,
              ),
          ),
      }
    },

    assemble: (c) => {
      const placed = new Set()
      viewer.scatter(c.parts)
      return {
        place(id) {
          placed.add(id)
          viewer.flash([id], 'correct')
          if (placed.size < c.parts.length) return render()
          if (!run.done) win('Everything is back where it belongs.')
        },
        hint() {
          const left = c.parts.find((id) => !placed.has(id))
          run.hints++
          run.say = ['warn', `${ctx.name(left)} went home by itself.`]
          viewer.home([left])
        },
        show() {
          viewer.home(c.parts)
        },
        body: () => [
          h(
            'div',
            { class: 'chips' },
            c.parts.map((id) =>
              h(
                'span',
                { class: 'chip ' + (placed.has(id) ? 'ok' : 'todo') },
                placed.has(id) && '✓ ',
                ctx.name(id),
              ),
            ),
          ),
          !run.done &&
            h(
              'p',
              { class: 'sub' },
              'Drag a part to move it. Drag empty space to turn the model.',
            ),
        ],
      }
    },

    pair: (c) => {
      const strand = ctx.model.pairing
      const rna = !!c.rna
      let i = 0,
        ring = null,
        miss = null
      ctx.rebuilt = true
      viewer.mutate(() => strand.clear(rna))
      const glow = () => {
        viewer.mark(null, null)
        if (i < strand.length) viewer.mark([strand.baseIds(i)[0]], 'hint')
      }
      glow()
      return {
        choose(base) {
          const template = strand.template(i)
          if (base !== complement(template, rna)) {
            miss = base
            return slip(
              `${BASES[base][0].toUpperCase() + BASES[base].slice(1)} does not pair with ${BASES[template]}.`,
            )
          }
          viewer.mutate(() => strand.place(i, base))
          const placed = strand.baseIds(i)[1]
          i++
          ring = miss = run.say = null
          glow()
          viewer.flash([placed], 'correct')
          if (i < strand.length) return render()
          win(
            rna
              ? 'The mRNA copy is complete. In RNA, uracil stands in for thymine.'
              : 'Strand complete. A pairs with T, and G pairs with C.',
          )
        },
        hint() {
          ring = complement(strand.template(i), rna)
          nudge('The right base has a ring around it.')
        },
        show() {
          viewer.mutate(() => {
            for (; i < strand.length; i++)
              strand.place(i, complement(strand.template(i), rna))
          })
          glow()
        },
        body() {
          if (run.done) return null
          const shake = miss
          miss = null
          return [
            h(
              'div',
              { class: 'bar' },
              h('i', { style: `width:${(i / strand.length) * 100}%` }),
            ),
            h(
              'p',
              { class: 'sub', style: 'margin:0' },
              `Base ${i + 1} of ${strand.length}. The glowing base is ${BASES[strand.template(i)]}. What pairs with it?`,
            ),
            h(
              'div',
              { class: 'bases' },
              ['A', rna ? 'U' : 'T', 'G', 'C'].map((base) =>
                h(
                  'button',
                  {
                    class:
                      'base' +
                      (base === ring ? ' nudge' : '') +
                      (base === shake ? ' miss' : ''),
                    type: 'button',
                    style: `background:#${strand.colour(base).toString(16).padStart(6, '0')}`,
                    onclick: () => kind.choose(base),
                  },
                  base,
                  h('small', {}, BASES[base]),
                ),
              ),
            ),
          ]
        },
      }
    },
  }
  /** The reactions of the challenge in play. */
  let kind = null

  const start = (index) =>
    go(() => {
      const c = list[index]
      const { model } = ctx
      mode = 'challenge'
      at = index
      selected = null
      run = { mistakes: 0, hints: 0, revealed: false, done: false, say: null }
      viewer.settle()
      viewer.spin(false)
      viewer.mark(null, null)
      viewer.tag(null)
      ctx.show(c.setup ? { hide: c.setup.hide, ghost: c.setup.ghost } : model.view)
      // Whatever the answer needs has to be there to be tapped.
      ctx.setVis(c.answer ?? c.parts ?? (c.part ? [c.part] : []), SOLID)
      ctx.apply({
        ...(c.type === 'pair' && model.pairing.controls),
        ...c.setup?.controls,
        ...c.setup?.toggles,
      })
      ctx.tools.sync()
      ctx.tools.allowExplode(c.type !== 'assemble' && c.type !== 'pair')
      ctx.onReset = () => viewer.explode(0)
      viewer.reset(ctx.solid())
      kind = kinds[c.type](c)
      viewer.on.pick = (id) => id && !run.done && kind.pick?.(id)
      viewer.on.place = (id) => kind.place?.(id)
      render()
    })

  function challengeView() {
    const c = list[at]
    const open = results.filter((r) => r === null).length
    const reveal = () => {
      run.revealed = true
      kind.show()
      if (!run.done) win('Here is the answer. Look it over, then move on.')
      if (list[at].explain)
        run.say = ['good', 'Here is the answer. ' + list[at].explain]
      render()
    }
    return [
      h(
        'div',
        { class: 'scroll' },
        h(
          'div',
          { class: 'eyebrow' },
          `Challenge ${at + 1} of ${list.length}`,
          h('span', { class: 'kind' }, TYPES[c.type]),
          !run.done &&
            open > 1 &&
            button('Skip', () => start(nextOpen(at + 1))(), 'btn quiet sm'),
        ),
        h('p', { class: 'prompt' }, c.prompt || FALLBACK[c.type]),
        kind.body(),
        run.say &&
          h(
            'div',
            { class: 'say ' + run.say[0], role: 'status' },
            h('span', {}, run.say[1]),
          ),
        run.done &&
          h(
            'div',
            { class: 'row split' },
            starsEl(run.earned),
            h('span', { class: 'sub', style: 'margin:0' }, VERDICT[run.earned]),
          ),
      ),
      h(
        'div',
        { class: 'foot' },
        run.done
          ? open
            ? button('Next challenge', () => start(nextOpen(at + 1))(), 'btn primary big')
            : button('See results', showResults, 'btn primary big')
          : [
              kind.primary?.(),
              h(
                'div',
                { class: 'row split' },
                button('Hint · costs a star', () => kind.hint(), 'btn quiet sm'),
                button('Show answer', reveal, 'btn quiet sm'),
              ),
            ],
      ),
    ]
  }

  // ---------- results ----------
  const showResults = go(() => {
    mode = 'results'
    run = selected = null
    ctx.home()
    ctx.tools.allowExplode(true)
    ctx.onReset = () => ctx.home()
    viewer.on.pick = viewer.on.place = () => {}
    viewer.spin(true)
    viewer.reset()
    ctx.tools.sync()
    render()
  })

  function resultsView() {
    const earned = results.reduce((sum, r) => sum + (r ?? 0), 0)
    const missed = results.findIndex((r) => r !== 3)
    return [
      h(
        'div',
        { class: 'scroll' },
        h(
          'div',
          { class: 'score' },
          h('b', {}, String(earned)),
          h('span', { class: 'sub', style: 'margin:0' }, `of ${list.length * 3} stars`),
        ),
        h(
          'div',
          {},
          list.map((c, i) =>
            h(
              'div',
              { class: 'result' },
              h('span', {}, c.prompt || FALLBACK[c.type]),
              starsEl(results[i] ?? 0),
            ),
          ),
        ),
      ),
      h(
        'div',
        { class: 'foot' },
        h(
          'div',
          { class: 'row even' },
          missed >= 0 && button('Retry missed', () => start(missed)(), 'btn'),
          button('Explore freely', explore, 'btn primary'),
        ),
      ),
    ]
  }

  // ---------- frame ----------
  function render() {
    if (gone) return
    const seg = (label, on, onclick) =>
      h('button', { type: 'button', 'aria-pressed': String(on), onclick }, label)
    hud.replaceChildren(
      ...[
        list.length > 0 &&
          h(
            'div',
            { class: 'seg glass' },
            seg('Explore', mode === 'explore', explore),
            seg('Challenges', mode !== 'explore', () => {
              if (mode !== 'explore') return
              const open = nextOpen(at)
              if (open < 0) showResults()
              else start(open)()
            }),
          ),
        preview &&
          h('button', { class: 'tool glass on', type: 'button', onclick: preview }, 'Back to editing'),
        mode !== 'explore' &&
          h(
            'div',
            {
              class: 'steps glass',
              role: 'img',
              'aria-label': `${done()} of ${list.length} challenges done`,
            },
            results.map((r, i) =>
              h('i', {
                class:
                  (r === null ? '' : r === 3 ? 'full' : r ? 'some' : 'none') +
                  (mode === 'challenge' && i === at ? ' now' : ''),
              }),
            ),
          ),
      ].filter(Boolean),
    )
    const view =
      mode === 'explore'
        ? exploreView()
        : mode === 'results'
          ? resultsView()
          : challengeView()
    const before = panel.dataset.mode === mode + at && panel.firstElementChild
    const top = before ? before.scrollTop : 0
    panel.dataset.mode = mode + at
    panel.replaceChildren(...view)
    panel.firstElementChild.scrollTop = top
  }

  explore()
  return {
    dispose() {
      gone = true
    },
  }
}
