// A minimal element builder. Every panel is rebuilt from state with it.

/** `h('button', { class: 'btn', onclick }, 'Label')`. Null and false children are skipped. */
export function h(tag, props, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value == null || value === false) continue
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value)
    else if (key === 'class') el.className = value
    else if (key === 'style') el.style.cssText = value
    else if (key === 'value') el.value = value
    else el.setAttribute(key, value === true ? '' : value)
  }
  el.append(...children.flat(3).filter((c) => c != null && c !== false))
  return el
}

/** A button that reports whether it is on to assistive technology. */
export const toggle = (label, on, change, cls = 'switch') =>
  h(
    'button',
    {
      class: cls,
      type: 'button',
      'aria-pressed': String(!!on),
      onclick: () => change(!on),
    },
    label,
  )

export const plural = (n, one, many = one + 's') =>
  n + ' ' + (n === 1 ? one : many)

/** Run `fn` at most once per frame with the latest arguments. */
export function perFrame(fn) {
  let pending = null
  return (...args) => {
    if (!pending) requestAnimationFrame(() => {
      const latest = pending
      pending = null
      fn(...latest)
    })
    pending = args
  }
}

/** Call `fn` once things go quiet; `flush()` runs a waiting call now. */
export function debounce(fn, ms) {
  let timer = 0,
    waiting = false
  const run = () => {
    clearTimeout(timer)
    waiting = true
    timer = setTimeout(run.flush, ms)
  }
  run.flush = () => {
    clearTimeout(timer)
    if (!waiting) return
    waiting = false
    fn()
  }
  return run
}
