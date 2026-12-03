// The trainer paints itself from the host's --theme-* tokens, which
// bootstrap.js copies onto <html> from `init.payload.theme`. jsdom does not
// resolve var(), so the test follows var() chains through the page's own
// stylesheet to find the colours the "Enable microphone" button ends up with.

import { describe, expect, it } from 'vitest'
import html from './index.html?raw'

// Host tokens as the app sends them (src/assets/css/main.css).
const LIGHT = {
  '--theme-background': 'rgb(247, 246, 243)',
  '--theme-foreground': 'rgb(23, 25, 35)',
  '--theme-primary': 'rgb(79, 70, 229)',
  '--theme-primary-foreground': 'rgb(255, 255, 255)',
}
const DARK = {
  '--theme-background': 'rgb(17, 24, 39)',
  '--theme-foreground': 'rgb(249, 250, 251)',
  '--theme-primary': 'rgb(129, 140, 248)',
  '--theme-primary-foreground': 'rgb(17, 24, 39)',
}

function mountWithTheme(theme) {
  document.documentElement.innerHTML = html.replace(/^[\s\S]*?<html[^>]*>/, '').replace(/<\/html>\s*$/, '')
  document.documentElement.removeAttribute('style')
  for (const [k, v] of Object.entries(theme)) document.documentElement.style.setProperty(k, v)
}

/** Declarations from plain (non-media) rules whose selector matches `el`. */
function declared(el, prop) {
  let value = ''
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (rule.selectorText && el.matches(rule.selectorText)) {
        const v = rule.style.getPropertyValue(prop)
        if (v) value = v.trim()
      }
    }
  }
  return value
}

/** Resolve var(--x, fallback) against inline host tokens, then :root rules. */
function resolve(value, depth = 0) {
  if (depth > 10) throw new Error(`var() cycle at ${value}`)
  const m = /^var\(\s*(--[\w-]+)\s*(?:,\s*([\s\S]+))?\)$/.exec(value)
  if (!m) return value
  const root = document.documentElement
  const own = root.style.getPropertyValue(m[1]).trim() || declared(root, m[1])
  return resolve(own || (m[2] ?? '').trim(), depth + 1)
}

function rgb(value) {
  const m = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(value)
  if (!m) throw new Error(`not an rgb() colour: ${value}`)
  return m.slice(1).map(Number)
}

function contrast(a, b) {
  const lum = (c) => {
    const [r, g, bl] = rgb(c).map((v) => {
      const s = v / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('Music Instrument Trainer theme', () => {
  for (const [name, theme] of [['light', LIGHT], ['dark', DARK]]) {
    it(`paints the Enable microphone button from the host ${name} theme`, () => {
      mountWithTheme(theme)
      const grant = document.getElementById('grant')
      expect(grant.textContent).toBe('Enable microphone')
      const bg = resolve(declared(grant, 'background-color') || declared(grant, 'background'))
      const fg = resolve(declared(grant, 'color'))
      expect(bg).toBe(theme['--theme-primary'])
      expect(fg).toBe(theme['--theme-primary-foreground'])
      expect(contrast(bg, fg)).toBeGreaterThanOrEqual(4.5)
    })

    it(`uses the host ${name} page colours`, () => {
      mountWithTheme(theme)
      const root = document.documentElement
      expect(resolve(declared(root, 'background') || declared(root, 'background-color'))).toBe(
        theme['--theme-background'],
      )
      expect(resolve(declared(root, 'color'))).toBe(theme['--theme-foreground'])
    })
  }
})
