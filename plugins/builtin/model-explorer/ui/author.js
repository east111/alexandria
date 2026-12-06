// The instructor's side: choose or upload a model, name its parts, and write
// challenges by tapping the answer on the model itself. Every change is sent
// to the host as the lesson's configuration; the host saves it with the lesson.
import { h, toggle, plural, debounce } from './ui.js'
import { TYPES, MAX_CHALLENGES, MAX_MODEL_BYTES, pack } from './quiz.js'
import { FORMATS } from './vendor/engine.js'
import { layers, shape } from './view.js'

const ABOUT = {
  find: 'The learner taps one part.',
  select: 'The learner taps every part that belongs.',
  name: 'One part glows; the learner picks its name.',
  order: 'The learner taps parts in sequence.',
  assemble: 'Parts come loose; the learner drags them home.',
  pair: 'The learner rebuilds the missing strand, base by base.',
}
const PLACEHOLDER = {
  find: 'Find the organ that filters your blood.',
  select: 'Select every part of the respiratory system.',
  name: 'What is the glowing part called?',
  order: 'Tap the route food takes, start to finish.',
  assemble: 'Put the parts back where they belong.',
  pair: 'Build the missing strand, one base at a time.',
}
const MAX_PARTS_LISTED = 300
const field = (label, control) =>
  h('label', { class: 'field' }, h('span', {}, label), control)
const sameSet = (a, b) =>
  a.length === b.length && a.every((id) => b.includes(id))

export function author(ctx, { tab = 'model', preview }) {
  const { viewer, panel, hud } = ctx
  const lesson = ctx.lesson
  /** Index of the challenge being edited, the part being renamed, and transient UI state. */
  let open = null,
    focus = null,
    adding = false,
    status = null,
    busy = false,
    gone = false

  const push = debounce(async () => {
    try {
      await window.alex.emitEvent('author_config', lesson)
    } catch (err) {
      status = err.message || 'The lesson could not be saved.'
      render()
    }
  }, 350)

  // ---------- model ----------
  async function setModel(setting) {
    if (busy) return
    busy = true
    status = null
    const before = lesson.model
    lesson.model = setting
    try {
      await ctx.open()
      for (const id of Object.keys(lesson.parts))
        if (!viewer.has(id)) delete lesson.parts[id]
      push()
    } catch (err) {
      status = err.message || 'This model could not be opened.'
      lesson.model = before
      await ctx.open().catch(() => {})
    }
    busy = false
    if (gone) return
    open = focus = null
    ctx.tools.sync()
    idle()
    render()
  }

  async function upload() {
    let file
    try {
      file = (await window.alex.pickFiles({ multiple: false })).files?.[0]
    } catch (err) {
      status = err.message || 'The file could not be read.'
      return render()
    }
    if (!file) return
    const format = file.name.split('.').pop().toLowerCase()
    const fail = (message) => {
      status = message
      render()
    }
    if (!Object.hasOwn(FORMATS, format))
      return fail(
        `".${format}" files are not supported. Export the model as GLB instead.`,
      )
    const packed = await pack(
      file.data instanceof Uint8Array ? file.data : new Uint8Array(file.data),
    )
    if (packed.size > MAX_MODEL_BYTES)
      return fail(
        `This file is ${(packed.size / 1e6).toFixed(1)} MB after compression; the limit is ${MAX_MODEL_BYTES / 1e6} MB. Simplify the mesh or shrink its textures.`,
      )
    await setModel({
      name: file.name.slice(0, 80),
      format,
      data: packed.data,
      ...(packed.gzip && { gzip: true }),
    })
  }

  function modelTab() {
    const model = lesson.model
    const option = (title, about, on, choose) =>
      h(
        'button',
        { class: 'pick', type: 'button', 'aria-pressed': String(on), onclick: choose },
        h('span', {}, h('b', {}, title), h('small', {}, about)),
      )
    const strand = model?.builtin === 'dna' && ctx.model?.pairing
    const sequence =
      strand &&
      Array.from({ length: strand.length }, (_, i) => strand.template(i)).join('')
    return [
      option(
        'DNA double helix',
        'Type any sequence; add a mutation to hunt for.',
        model?.builtin === 'dna',
        () => model?.builtin !== 'dna' && setModel({ builtin: 'dna' }),
      ),
      strand &&
        h(
          'div',
          { class: 'row even', style: 'align-items:flex-start' },
          field(
            'Sequence, 4 to 24 bases',
            h('input', {
              class: 'input',
              value: sequence,
              maxlength: 24,
              autocapitalize: 'characters',
              spellcheck: 'false',
              onchange(event) {
                const typed = event.target.value.trim().toUpperCase()
                if (!/^[ATGC]{4,24}$/.test(typed)) {
                  status = 'Use 4 to 24 letters: A, T, G and C.'
                  return render()
                }
                setModel({ builtin: 'dna', sequence: typed })
              },
            }),
          ),
          field(
            'Mutation',
            h(
              'select',
              {
                class: 'input',
                onchange(event) {
                  const at = event.target.value
                  setModel({
                    builtin: 'dna',
                    sequence,
                    ...(at !== '' && { mismatch: [+at] }),
                  })
                },
              },
              h('option', { value: '' }, 'None'),
              [...sequence].map((base, i) =>
                h(
                  'option',
                  { value: i, selected: model.mismatch?.[0] === i },
                  `Pair ${i + 1} (${base})`,
                ),
              ),
            ),
          ),
        ),
      option(
        'Human anatomy',
        '43 parts in 9 systems, with breathing and a heartbeat.',
        model?.builtin === 'anatomy',
        () => model?.builtin !== 'anatomy' && setModel({ builtin: 'anatomy' }),
      ),
      model?.data &&
        option(
          model.name,
          `Uploaded ${FORMATS[model.format]} model · ${plural(ctx.model?.parts.length ?? 0, 'part')}`,
          true,
          () => {},
        ),
      h(
        'button',
        { class: 'drop', type: 'button', onclick: upload, disabled: busy },
        h('b', {}, model?.data ? 'Replace with another file' : 'Upload your own model'),
        Object.keys(FORMATS)
          .map((f) => f.toUpperCase())
          .join(' · '),
        h('br'),
        `Up to ${MAX_MODEL_BYTES / 1e6} MB. Every mesh becomes a part you can name.`,
      ),
      status && h('div', { class: 'say bad', role: 'alert' }, h('span', {}, status)),
      field(
        'Introduction shown to learners',
        h('textarea', {
          class: 'input',
          maxlength: 600,
          placeholder: 'What is this model, and what should learners look for?',
          value: lesson.intro ?? '',
          oninput(event) {
            const text = event.target.value.trim()
            if (text) lesson.intro = text
            else delete lesson.intro
            push()
          },
        }),
      ),
    ]
  }

  // ---------- parts ----------
  function focusPart(id) {
    focus = id
    viewer.mark(null, null)
    if (id) viewer.mark([id], 'selected')
    viewer.tag(id, id && ctx.name(id))
    render()
    panel.querySelector('.editor')?.scrollIntoView({ block: 'nearest' })
  }

  function partsTab() {
    const edit = (part, key) => (event) => {
      const entry = { ...lesson.parts[part.id], [key]: event.target.value.trim() }
      if (!entry[key]) delete entry[key]
      if (Object.keys(entry).length) lesson.parts[part.id] = entry
      else delete lesson.parts[part.id]
      viewer.tag(part.id, ctx.name(part.id))
      push()
    }
    const all = ctx.model.parts
    return [
      h(
        'p',
        { class: 'sub', style: 'margin:0' },
        'Tap a part on the model, or pick one here, to rename it or rewrite what learners read about it.',
      ),
      all.slice(0, MAX_PARTS_LISTED).map((part) =>
        part.id === focus
          ? h(
              'div',
              { class: 'editor' },
              field(
                'Name',
                h('input', {
                  class: 'input',
                  maxlength: 60,
                  placeholder: part.name,
                  value: lesson.parts[part.id]?.name ?? '',
                  oninput: edit(part, 'name'),
                }),
              ),
              field(
                'What learners read about it',
                h('textarea', {
                  class: 'input',
                  maxlength: 400,
                  placeholder: part.note || 'One or two sentences.',
                  value: lesson.parts[part.id]?.note ?? '',
                  oninput: edit(part, 'note'),
                }),
              ),
              h(
                'div',
                { class: 'row split' },
                h('span', {}),
                h(
                  'button',
                  { class: 'btn sm', type: 'button', onclick: () => focusPart(null) },
                  'Done',
                ),
              ),
            )
          : h(
              'button',
              { class: 'item', type: 'button', onclick: () => focusPart(part.id) },
              h('span', {}, ctx.name(part.id)),
              lesson.parts[part.id] && h('small', {}, 'Edited'),
            ),
      ),
      all.length > MAX_PARTS_LISTED &&
        h(
          'p',
          { class: 'fine' },
          `Showing the first ${MAX_PARTS_LISTED} of ${all.length} parts. Tap any part on the model to edit it.`,
        ),
    ]
  }

  // ---------- challenges ----------
  const answerOf = (c) =>
    c.type === 'name' ? (c.part ? [c.part] : []) : (c.answer ?? c.parts ?? [])
  /** Why a learner would not be given this challenge, or null when it is ready. */
  function problem(c) {
    if (c.type === 'pair') return ctx.model.pairing ? null : 'Needs the DNA model'
    const ids = answerOf(c)
    if (ids.some((id) => !viewer.has(id))) return 'Parts missing'
    const least = c.type === 'order' || c.type === 'assemble' ? 2 : 1
    if (ids.length < least) return least === 2 ? 'Needs 2 parts' : 'Needs an answer'
    return null
  }
  /** Slider and switch values a challenge of this kind starts from before the instructor changes any. */
  const defaults = (c) => ({
    ...Object.fromEntries(
      [...ctx.model.controls, ...ctx.model.toggles].map((i) => [i.id, i.value]),
    ),
    ...(c.type === 'pair' && ctx.model.pairing?.controls),
  })
  function paint(c) {
    viewer.mark(null, null)
    viewer.tag(null)
    viewer.mark(answerOf(c), c.type === 'name' ? 'hint' : 'selected')
  }
  /** Put the stage in the state the learner will meet, with the answer marked. */
  function stage(c) {
    viewer.settle()
    ctx.show(c.setup ? { hide: c.setup.hide, ghost: c.setup.ghost } : ctx.model.view)
    ctx.apply({ ...defaults(c), ...c.setup?.controls, ...c.setup?.toggles })
    ctx.tools.sync()
    paint(c)
    viewer.reset(ctx.solid())
    ctx.onReset = () => viewer.explode(0)
    viewer.on.pick = (id) => {
      if (!id || c.type === 'pair') return
      if (c.type === 'name') c.part = id
      else {
        const ids = answerOf(c)
        const at = ids.indexOf(id)
        if (at >= 0) ids.splice(at, 1)
        else if (c.type !== 'assemble' || ids.length < 12) ids.push(id)
      }
      paint(c)
      push()
      render()
    }
  }
  /** Record how the stage differs from the model's usual view, or nothing when it does not. */
  function keepView(c) {
    const view = ctx.view()
    const usual = ctx.model.view ?? {}
    const start = defaults(c)
    const changed = (inputs) =>
      Object.fromEntries(
        inputs
          .filter((i) => ctx.values[i.id] !== start[i.id])
          .map((i) => [i.id, ctx.values[i.id]]),
      )
    const controls = changed(ctx.model.controls)
    const toggles = changed(ctx.model.toggles)
    const plain =
      sameSet(view.hide, usual.hide ?? []) &&
      sameSet(view.ghost, usual.ghost ?? []) &&
      !Object.keys(controls).length &&
      !Object.keys(toggles).length
    if (plain) delete c.setup
    else
      c.setup = {
        ...(view.hide.length && { hide: view.hide }),
        ...(view.ghost.length && { ghost: view.ghost }),
        ...(Object.keys(controls).length && { controls }),
        ...(Object.keys(toggles).length && { toggles }),
      }
    push()
  }
  function retype(c, type) {
    const ids = answerOf(c)
    for (const key of ['answer', 'parts', 'part', 'choices', 'rna']) delete c[key]
    c.type = type
    if (type === 'name') Object.assign(c, { part: ids[0] ?? '', choices: [] })
    else if (type === 'assemble') c.parts = ids.slice(0, 12)
    else if (type !== 'pair') c.answer = ids
  }
  function edit(index) {
    open = index
    adding = false
    if (index === null) idle()
    else stage(lesson.challenges[index])
    render()
    panel.querySelector('.editor')?.scrollIntoView({ block: 'nearest' })
  }

  function editor(c, index) {
    const ids = answerOf(c)
    const remove = (id) => () => {
      ids.splice(ids.indexOf(id), 1)
      paint(c)
      push()
      render()
    }
    const chips = h(
      'div',
      { class: 'chips' },
      ids.length
        ? ids.map((id, i) =>
            h(
              'button',
              {
                class: 'chip sel',
                type: 'button',
                'aria-label': 'Remove ' + ctx.name(id),
                onclick: remove(id),
              },
              c.type === 'order' && h('b', {}, String(i + 1)),
              viewer.has(id) ? ctx.name(id) : 'Missing part',
              h('i', {}, '✕'),
            ),
          )
        : h('span', { class: 'chip todo' }, 'Tap parts on the model'),
    )
    const answer = {
      find: () => field('Right answers · any one of them counts', chips),
      select: () => [
        field('Answer · every part the learner must select', chips),
        ctx.model.groups.length > 0 &&
          h(
            'select',
            {
              class: 'input',
              'aria-label': 'Add a whole group',
              onchange(event) {
                const group = ctx.model.groups[+event.target.value]
                for (const id of group?.parts ?? [])
                  if (!ids.includes(id)) ids.push(id)
                paint(c)
                push()
                render()
              },
            },
            h('option', { value: '' }, 'Add a whole group…'),
            ctx.model.groups.map((group, i) =>
              h('option', { value: i }, `${group.name} (${group.parts.length})`),
            ),
          ),
      ],
      order: () => field('Answer · tap parts in the right order', chips),
      assemble: () => field('Parts that come loose · 2 to 12', chips),
      name: () => [
        field(
          'Part to name',
          h(
            'div',
            { class: 'chips' },
            h(
              'span',
              { class: 'chip ' + (c.part ? 'sel' : 'todo') },
              c.part ? ctx.name(c.part) : 'Tap a part on the model',
            ),
          ),
        ),
        field(
          'Wrong names to offer · optional, separated by commas',
          h('input', {
            class: 'input',
            placeholder: 'Left blank, other parts of the model are used',
            value: (c.choices ?? []).join(', '),
            oninput(event) {
              c.choices = event.target.value
                .split(',')
                .map((name) => name.trim())
                .filter(Boolean)
                .slice(0, 6)
              push()
            },
          }),
        ),
      ],
      pair: () =>
        h(
          'div',
          { class: 'row' },
          toggle('Build an mRNA copy instead of DNA', c.rna, (on) => {
            if (on) c.rna = true
            else delete c.rna
            push()
            render()
          }),
        ),
    }
    const move = (by) => () => {
      const to = index + by
      lesson.challenges.splice(to, 0, lesson.challenges.splice(index, 1)[0])
      open = to
      push()
      render()
    }
    const rows = layers(ctx, () => {
      keepView(c)
      render()
    })
    const shapes = shape(ctx, (redraw) => {
      keepView(c)
      if (redraw) render()
    })
    return h(
      'div',
      { class: 'editor' },
      field(
        'Type',
        h(
          'select',
          {
            class: 'input',
            onchange(event) {
              retype(c, event.target.value)
              stage(c)
              push()
              render()
            },
          },
          Object.entries(TYPES).map(([type, label]) =>
            h(
              'option',
              {
                value: type,
                selected: type === c.type,
                disabled: type === 'pair' && !ctx.model.pairing,
              },
              label,
            ),
          ),
        ),
      ),
      field(
        'Question',
        h('textarea', {
          class: 'input',
          maxlength: 300,
          placeholder: PLACEHOLDER[c.type],
          value: c.prompt,
          oninput(event) {
            c.prompt = event.target.value.trim()
            push()
          },
        }),
      ),
      answer[c.type](),
      field(
        'Shown once it is solved · optional',
        h('textarea', {
          class: 'input',
          maxlength: 300,
          placeholder: 'Why is that the answer?',
          value: c.explain ?? '',
          oninput(event) {
            const text = event.target.value.trim()
            if (text) c.explain = text
            else delete c.explain
            push()
          },
        }),
      ),
      (rows || shapes) && [
        h('div', { class: 'label' }, 'Starting view'),
        h(
          'p',
          { class: 'fine' },
          'Whatever you set here is how the learner first sees the model.',
        ),
        shapes,
        rows,
      ],
      h(
        'div',
        { class: 'row split' },
        h(
          'span',
          { class: 'row' },
          h('button', { class: 'btn sm', type: 'button', disabled: index === 0, onclick: move(-1) }, 'Move up'),
          h(
            'button',
            {
              class: 'btn sm',
              type: 'button',
              disabled: index === lesson.challenges.length - 1,
              onclick: move(1),
            },
            'Move down',
          ),
        ),
        h(
          'span',
          { class: 'row' },
          h(
            'button',
            {
              class: 'btn sm danger',
              type: 'button',
              onclick() {
                lesson.challenges.splice(index, 1)
                push()
                edit(null)
              },
            },
            'Delete',
          ),
          h('button', { class: 'btn sm', type: 'button', onclick: () => edit(null) }, 'Done'),
        ),
      ),
    )
  }

  function challengesTab() {
    return [
      !lesson.challenges.length &&
        !adding &&
        h(
          'p',
          { class: 'sub', style: 'margin:0' },
          'No challenges yet. Learners can still explore the model; add a challenge to test what they found.',
        ),
      lesson.challenges.map((c, i) => {
        if (i === open) return editor(c, i)
        const flaw = problem(c)
        return h(
          'button',
          { class: 'item', type: 'button', onclick: () => edit(i) },
          h('b', {}, String(i + 1)),
          h('span', {}, c.prompt || PLACEHOLDER[c.type]),
          h('small', { class: flaw ? 'flag' : '' }, flaw ?? TYPES[c.type]),
        )
      }),
      adding &&
        h(
          'div',
          { class: 'menu' },
          Object.entries(TYPES)
            .filter(([type]) => type !== 'pair' || ctx.model.pairing)
            .map(([type, label]) =>
              h(
                'button',
                {
                  type: 'button',
                  onclick() {
                    const c = { type, prompt: '' }
                    retype(c, type)
                    lesson.challenges.push(c)
                    push()
                    edit(lesson.challenges.length - 1)
                  },
                },
                h('b', {}, label),
                h('small', {}, ABOUT[type]),
              ),
            ),
        ),
    ]
  }

  // ---------- frame ----------
  /** The stage when nothing is being edited: the whole model, parts tappable on the Parts tab. */
  function idle() {
    if (!ctx.model) return
    ctx.home()
    ctx.onReset = () => ctx.home()
    viewer.on.pick = (id) => tab === 'parts' && focusPart(id)
  }
  function show(next) {
    tab = next
    open = focus = status = null
    adding = false
    idle()
    render()
  }

  function render() {
    if (gone) return
    const picking = open !== null && lesson.challenges[open]?.type !== 'pair'
    hud.replaceChildren(
      ...(picking
        ? [h('div', { class: 'note glass' }, 'Tap parts to set the answer')]
        : []),
    )
    const ready = !!ctx.model
    const tabButton = (id, label, count) =>
      h(
        'button',
        {
          type: 'button',
          'aria-pressed': String(tab === id),
          disabled: id !== 'model' && !ready,
          onclick: () => tab !== id && show(id),
        },
        label,
        count > 0 && h('em', {}, String(count)),
      )
    const body =
      tab === 'parts' ? partsTab() : tab === 'challenges' ? challengesTab() : modelTab()
    const key = tab + open
    const before = panel.dataset.mode === key && panel.querySelector('.scroll')
    const top = before ? before.scrollTop : 0
    panel.dataset.mode = key
    const scroll = h('div', { class: 'scroll' }, body)
    panel.replaceChildren(
      h(
        'div',
        { class: 'tabs' },
        tabButton('model', 'Model'),
        tabButton('parts', 'Parts', ctx.model?.parts.length),
        tabButton('challenges', 'Challenges', lesson.challenges.length),
      ),
      scroll,
      h(
        'div',
        { class: 'foot' },
        h(
          'div',
          { class: 'row even' },
          tab === 'challenges' &&
            h(
              'button',
              {
                class: 'btn',
                type: 'button',
                disabled: lesson.challenges.length >= MAX_CHALLENGES,
                onclick() {
                  adding = !adding
                  if (adding) open = null
                  idle()
                  render()
                  panel.querySelector('.menu')?.scrollIntoView({ block: 'nearest' })
                },
              },
              adding ? 'Cancel' : 'Add challenge',
            ),
          h(
            'button',
            {
              class: 'btn primary',
              type: 'button',
              disabled: !ready,
              onclick: () => preview(tab),
            },
            'Try as learner',
          ),
        ),
      ),
    )
    scroll.scrollTop = top
  }

  if (!ctx.model) tab = 'model'
  idle()
  render()
  return {
    dispose() {
      gone = true
      push.flush()
    },
  }
}
