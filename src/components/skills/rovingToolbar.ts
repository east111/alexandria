import type { Directive } from 'vue'

/**
 * Makes a row of buttons one Tab stop, as a toolbar: Tab reaches the row
 * once, and Left, Right, Home and End move between its buttons. The stop is
 * the button last focused, else the pressed one, else the first. Only the
 * element's own buttons take part (direct children, or direct children of an
 * element marked `data-roving-group`), so a field such as a select inside the
 * row keeps its own stop.
 *
 * Without it a learner on the keyboard passes every field chip and toggle on
 * the way to the graph.
 */
const ITEMS = ':scope > button, :scope > [data-roving-group] > button'

function items(root: HTMLElement): HTMLButtonElement[] {
  return [...root.querySelectorAll<HTMLButtonElement>(ITEMS)].filter(button => !button.disabled)
}
const current = new WeakMap<HTMLElement, HTMLButtonElement>()

function sync(root: HTMLElement): void {
  const all = [...root.querySelectorAll<HTMLButtonElement>(ITEMS)], enabled = all.filter(button => !button.disabled)
  const kept = current.get(root)
  const stop = kept && enabled.includes(kept) ? kept : enabled.find(button => button.getAttribute('aria-pressed') === 'true') ?? enabled[0]
  for (const button of all) button.tabIndex = button === stop ? 0 : -1
}

function keyDown(event: KeyboardEvent): void {
  const root = event.currentTarget as HTMLElement, from = event.target
  if (event.ctrlKey || event.metaKey || event.altKey || !(from instanceof HTMLButtonElement)) return
  const list = items(root), index = list.indexOf(from)
  if (index < 0) return
  const forward = getComputedStyle(root).direction === 'rtl' ? 'ArrowLeft' : 'ArrowRight'
  const back = forward === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight'
  const next = event.key === forward ? list[(index + 1) % list.length]
    : event.key === back ? list[(index - 1 + list.length) % list.length]
      : event.key === 'Home' ? list[0] : event.key === 'End' ? list[list.length - 1] : undefined
  if (!next) return
  event.preventDefault()
  // The key moved within the toolbar: it does not also pan a map or move a tab behind it.
  event.stopPropagation()
  next.focus()
}

function focusIn(event: FocusEvent): void {
  const root = event.currentTarget as HTMLElement
  if (event.target instanceof HTMLButtonElement && items(root).includes(event.target)) {
    current.set(root, event.target)
    sync(root)
  }
}

export const vRovingToolbar: Directive<HTMLElement> = {
  mounted(element) {
    if (!element.hasAttribute('role')) element.setAttribute('role', 'toolbar')
    element.addEventListener('keydown', keyDown)
    element.addEventListener('focusin', focusIn)
    sync(element)
  },
  updated: sync,
  unmounted(element) {
    element.removeEventListener('keydown', keyDown)
    element.removeEventListener('focusin', focusIn)
  },
}
