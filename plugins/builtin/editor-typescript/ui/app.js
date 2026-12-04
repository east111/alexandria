// Code editor plugin UI, shared by every language (config.js names the one).
//
// CodeMirror 6 plus the language's wasm engine (the same artifact the host
// grades with) run on the iframe's main thread: the sandboxed opaque-origin
// iframe cannot spawn a plugin:// Worker. The engine loads on the first run, so
// the task and the editor appear without waiting for the ~4 MB module.

;(function () {
  'use strict'

  const CM = self.AlexCM6
  const LANG_ID = (self.ALEX_EDITOR || {}).lang || 'javascript'
  const LANG = {
    javascript: {
      name: 'JavaScript',
      mode: () => CM.javascript(),
      input: 'Each readLine() call reads one line',
      starter:
        '// Print with console.log; read input with readLine().\n' +
        'const n = Number(readLine());\nconsole.log(n * 2);\n',
    },
    typescript: {
      name: 'TypeScript',
      mode: () => CM.javascript({ typescript: true }),
      input: 'Each readLine() call reads one line',
      starter:
        '// Types are removed before running. Read input with readLine().\n' +
        'const n: number = Number(readLine());\nconsole.log(n * 2);\n',
    },
    cpp: {
      name: 'C++',
      mode: () => CM.cpp(),
      input: 'Read by cin',
      starter:
        '#include <iostream>\nusing namespace std;\n\n' +
        'int main() {\n    int n;\n    cin >> n;\n    cout << n * 2 << endl;\n    return 0;\n}\n',
    },
    python: {
      name: 'Python',
      mode: () => CM.python(),
      input: 'Each input() call reads one line',
      starter:
        '# Print with print(); read input with input().\n' +
        'n = int(input())\nprint(n * 2)\n',
    },
  }[LANG_ID]
  const LIVE_MS = 400
  const SAVE_MS = 600
  const INIT_TIMEOUT_MS = 6000

  const el = (id) => document.getElementById(id)
  const app = el('app')
  const host = self.alex

  /** `h('p', { class: 'note' }, 'text')`; null and false children are skipped. */
  function h(tag, props, ...children) {
    const node = document.createElement(tag)
    for (const [key, value] of Object.entries(props || {})) {
      if (value == null || value === false) continue
      if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
      else if (key === 'class') node.className = value
      else node.setAttribute(key, value === true ? '' : value)
    }
    node.append(...children.flat().filter((c) => c != null && c !== false))
    return node
  }

  let view = null
  let content = { tests: [] }
  let started = false
  /** One entry per visible test once they have run: `{ passed, got, error }`. */
  let outcomes = []
  let liveTimer = 0
  let saveTimer = 0
  let initTimer = 0
  /** Bumped by every run so a slow earlier run cannot overwrite a later one. */
  let turn = 0

  // ---------- the engine (main thread, loaded on first use) ----------
  const runner = (() => {
    let ready = null
    let instance = null
    const load = () =>
      new Promise((resolve, reject) => {
        if (self.ALEX_RUNNER_WASM_B64) return resolve()
        const script = h('script', { src: 'vendor/runner-wasm.js' })
        script.onload = resolve
        script.onerror = () => reject(Error(LANG.name + ' could not be loaded.'))
        document.head.append(script)
      })
    // The engine is several megabytes, so its first load shows the host's
    // progress card over the editor.
    const init = () => {
      if (ready) return ready
      void host?.progress?.({
        title: 'Starting ' + LANG.name,
        detail: 'Loading the ' + LANG.name + ' engine on this device…',
      })
      ready = load()
        .then(() => {
          const bytes = Uint8Array.from(atob(self.ALEX_RUNNER_WASM_B64), (c) =>
            c.charCodeAt(0),
          )
          return WebAssembly.instantiate(bytes, {})
        })
        .then((result) => {
          instance = result.instance
        })
        .finally(() => void host?.progress?.(null))
      return ready
    }
    function call(fn, payload) {
      const ex = instance.exports
      const input = new TextEncoder().encode(JSON.stringify(payload))
      const ptr = ex.alex_alloc(input.length)
      if (ptr <= 0) throw Error('Out of memory.')
      new Uint8Array(ex.memory.buffer, ptr, input.length).set(input)
      const packed = ex[fn](ptr, input.length) // i64: pointer high, length low
      const out = new Uint8Array(
        ex.memory.buffer,
        Number(packed >> 32n),
        Number(packed & 0xffffffffn),
      ).slice()
      try {
        ex.alex_dealloc?.(ptr, input.length)
      } catch {
        /* Freeing is a courtesy; the result is already copied out. */
      }
      return JSON.parse(new TextDecoder().decode(out))
    }
    return {
      get loaded() {
        return !!instance
      },
      run: (source, stdin) =>
        init().then(() => call('alex_run', { source, stdin })),
      grade: (envelope) => init().then(() => call('alex_grade', envelope)),
    }
  })()

  // ---------- editor ----------
  const scheme = new CM.Compartment()
  const dark = () => {
    const rgb = getComputedStyle(document.documentElement)
      .backgroundColor.match(/[\d.]+/g)
      ?.map(Number)
    return !!rgb && 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] < 128
  }
  function colours() {
    const isDark = dark()
    document.documentElement.dataset.scheme = isDark ? 'dark' : 'light'
    return isDark
      ? CM.oneDark
      : CM.syntaxHighlighting(CM.defaultHighlightStyle, { fallback: true })
  }
  const source = () => (view ? view.state.doc.toString() : '')

  function makeEditor(initial) {
    view?.destroy()
    view = new CM.EditorView({
      parent: el('editor'),
      state: CM.EditorState.create({
        doc: initial,
        extensions: [
          CM.lineNumbers(),
          CM.highlightActiveLineGutter(),
          CM.history(),
          CM.drawSelection(),
          CM.dropCursor(),
          CM.indentOnInput(),
          CM.bracketMatching(),
          CM.closeBrackets(),
          CM.autocompletion(),
          CM.highlightActiveLine(),
          CM.highlightSelectionMatches(),
          LANG.mode(),
          scheme.of(colours()),
          CM.keymap.of([
            { key: 'Mod-Enter', run: () => (runTests(), true) },
            ...CM.closeBracketsKeymap,
            ...CM.defaultKeymap,
            ...CM.historyKeymap,
            ...CM.completionKeymap,
            ...CM.searchKeymap,
            CM.indentWithTab,
          ]),
          CM.EditorView.updateListener.of((update) => {
            if (update.docChanged) edited()
          }),
        ],
      }),
    })
    // The iframe can mount while its container has no height yet (a tab
    // switch); measure again once layout settles so the editor is not blank.
    for (const ms of [0, 200]) setTimeout(() => view?.requestMeasure(), ms)
  }

  function edited() {
    if (el('live').checked) {
      clearTimeout(liveTimer)
      liveTimer = setTimeout(() => run(true), LIVE_MS)
    }
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      host?.persistState({ source: source() }).catch(() => {})
    }, SAVE_MS)
  }

  // ---------- panes ----------
  const TABS = [
    ['task', 'Task'],
    ['code', 'Code'],
    ['result', 'Result'],
  ]
  function show(tab) {
    app.dataset.tab = tab
    for (const button of el('tabs').children)
      button.setAttribute('aria-selected', String(button.dataset.tab === tab))
    if (tab === 'code') view?.requestMeasure()
  }
  /** A dot on the Result tab says how the last run went without opening it. */
  function flag(state) {
    const dot = el('tabs').querySelector('.dot')
    dot.className = 'dot ' + (state || '')
  }
  el('tabs').append(
    ...TABS.map(([id, label]) =>
      h(
        'button',
        {
          type: 'button',
          role: 'tab',
          'data-tab': id,
          onclick: () => show(id),
        },
        label,
        id === 'result' && h('span', { class: 'dot' }),
      ),
    ),
  )

  const text = (value) => (value === '' || value == null ? '(nothing)' : value)
  const title = (test, i) => {
    const name = test?.name || 'Example ' + (i + 1)
    return name[0].toUpperCase() + name.slice(1)
  }
  const md = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>')

  function renderTask() {
    el('title').textContent = content.title || LANG.name
    el('statement').innerHTML = md(content.prompt || content.statement_md)
    el('examples').replaceChildren(
      ...content.tests.map((test, i) => {
        const outcome = outcomes[i]
        const state = outcome ? (outcome.passed ? 'pass' : 'fail') : ''
        return h(
          'article',
          { class: 'example ' + state },
          h(
            'header',
            null,
            title(test, i),
            h(
              'span',
              { class: 'mark' },
              outcome ? (outcome.passed ? '✓ Passed' : '✗ Failed') : '',
            ),
          ),
          h(
            'div',
            { class: 'io' },
            h(
              'div',
              null,
              h('span', { class: 'label' }, 'Input'),
              h('pre', null, text(test.stdin)),
            ),
            h(
              'div',
              null,
              h('span', { class: 'label' }, 'Expected output'),
              h('pre', null, text(test.expected_stdout)),
            ),
          ),
        )
      }),
    )
  }

  const output = (...nodes) => el('output').replaceChildren(...nodes)
  const busy = (message) => output(h('p', { class: 'empty' }, message))
  const idle = () =>
    output(
      h(
        'p',
        { class: 'empty' },
        content.tests.length
          ? 'Run tests to check your code against the examples, then submit it for a grade.'
          : 'Run your code to see what it prints, then submit it for a grade.',
      ),
    )
  const failure = (err) =>
    output(h('p', { class: 'note fail' }, err?.message || String(err)))

  // ---------- actions ----------
  /** Start an action; the result is dropped if another one starts meanwhile. */
  function begin(message, quiet) {
    const mine = ++turn
    if (!quiet) {
      busy(message)
      show('result')
    }
    return () => mine === turn
  }
  const engine = (message) =>
    runner.loaded ? message : 'Starting ' + LANG.name + '…'

  function run(quiet) {
    const code = source()
    if (!code.trim()) return idle()
    const current = begin(engine('Running…'), quiet === true)
    runner.run(code, el('stdin').value).then(
      (r) => {
        if (!current()) return
        flag(r.stderr ? 'fail' : '')
        output(
          h('span', { class: 'label' }, 'Output'),
          h('pre', { class: 'out' }, text(r.stdout)),
          r.stderr && h('pre', { class: 'out err' }, r.stderr),
        )
      },
      (err) => current() && failure(err),
    )
  }

  function runTests() {
    if (!content.tests.length) return run()
    const current = begin(engine('Running tests…'))
    runner
      .grade({
        version: '1',
        content: { tests: content.tests },
        submission: { source: source() },
      })
      .then(
        (record) => {
          if (!current()) return
          outcomes = record.details?.cases ?? []
          const passed = outcomes.filter((c) => c.passed).length
          const all = passed === outcomes.length
          flag(all ? 'pass' : 'fail')
          renderTask()
          output(
            h(
              'div',
              { class: 'verdict ' + (all ? 'pass' : 'fail') },
              h(
                'b',
                null,
                all
                  ? 'All examples pass'
                  : passed + ' of ' + outcomes.length + ' examples pass',
              ),
              all && h('span', null, 'Submit to check the hidden tests.'),
            ),
            ...outcomes.map((c, i) => caseCard(c, content.tests[i], i)),
          )
        },
        (err) => current() && failure(err),
      )
  }

  function caseCard(outcome, test, i) {
    return h(
      'article',
      { class: 'case ' + (outcome.passed ? 'pass' : 'fail') },
      h(
        'header',
        null,
        title(test ?? outcome, i),
        h(
          'span',
          { class: 'mark' },
          outcome.passed ? '✓ Passed' : '✗ Failed',
        ),
      ),
      !outcome.passed &&
        (outcome.error
          ? h('pre', { class: 'out err' }, outcome.error)
          : h(
              'div',
              { class: 'diff' },
              h(
                'div',
                null,
                h('span', { class: 'label' }, 'Expected'),
                h('pre', null, text(test?.expected_stdout)),
              ),
              h(
                'div',
                null,
                h('span', { class: 'label' }, 'Your output'),
                h('pre', null, text(outcome.got)),
              ),
            )),
    )
  }

  function submit() {
    const current = begin('Grading… the first submission can take a moment.')
    el('submit').disabled = true
    host
      .submit({ source: source() })
      .then(
        (result) => {
          if (!current()) return
          const score = Math.round((Number(result?.score) || 0) * 100)
          const full = score === 100
          flag(full ? 'pass' : 'fail')
          output(
            h(
              'div',
              { class: 'verdict ' + (full ? 'pass' : 'fail') },
              h('b', { class: 'score' }, score + '%'),
              h(
                'span',
                null,
                full
                  ? 'Every test passed, hidden ones included.'
                  : 'Some hidden tests failed. Think about unusual inputs, then submit again.',
              ),
            ),
          )
        },
        (err) => {
          if (!current()) return
          const message = String(err?.message || err)
          failure(
            Error(
              /enrol/i.test(message)
                ? 'Enrol in the course to submit for a grade. Run tests still works here.'
                : message,
            ),
          )
        },
      )
      .finally(() => {
        el('submit').disabled = false
      })
  }

  function startOver() {
    const starter = content.starter_code || LANG.starter
    // One edit, so undo brings the learner's code back.
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: starter },
    })
    view.focus()
  }

  // ---------- boot ----------
  function start(payload, state) {
    clearTimeout(initTimer)
    content = payload && typeof payload === 'object' ? payload : {}
    if (!Array.isArray(content.tests)) content.tests = []
    outcomes = []
    turn++
    el('lang').textContent = LANG.name
    el('stdin').placeholder = LANG.input
    el('stdin').value = content.tests[0]?.stdin ?? ''
    try {
      renderTask()
      makeEditor(state?.source || content.starter_code || LANG.starter)
    } catch (err) {
      return failure(Error('The editor could not start. ' + (err?.message || '')))
    }
    idle()
    flag('')
    for (const id of ['run', 'test', 'reset']) el(id).disabled = false
    el('submit').disabled = !host
    started = true
  }

  el('run').onclick = () => run()
  el('test').onclick = runTests
  el('submit').onclick = submit
  el('reset').onclick = startOver
  el('live').onchange = () => el('live').checked && run(true)
  show('task')

  if (host) {
    el('statement').textContent = 'Loading…'
    host.onHost((message) => {
      if (message?.type === 'theme_changed')
        return view?.dispatch({ effects: scheme.reconfigure(colours()) })
      if (message?.type !== 'init') return
      start(message.payload?.content, message.payload?.state)
    })
    // Say so when the handshake stalls instead of showing an empty pane.
    initTimer = setTimeout(() => {
      if (started) return
      start({ prompt: 'The task did not load. Try reopening this lesson.' })
    }, INIT_TIMEOUT_MS)
    void host.ready([])
  } else {
    start({
      title: 'Preview',
      prompt: 'Opened outside the app: Run and Run tests work, Submit does not.',
      tests: [{ name: 'Example', stdin: '4', expected_stdout: '8' }],
    })
  }
})()
