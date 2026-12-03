import { afterEach, describe, expect, it } from 'vitest'
import {
  chartColors,
  createChart,
  formatTick,
  frameFor,
  nearestPoint,
  panView,
  sampleCurve,
  ticks,
  tickStep,
  toData,
  toScreen,
  zoomView,
} from './chart.js'

describe('tick steps', () => {
  it('picks 1, 2 or 5 times a power of ten for about the asked number of ticks', () => {
    expect(tickStep(20, 10)).toBe(2)
    expect(tickStep(10, 10)).toBe(1)
    expect(tickStep(2.4, 6)).toBe(0.5)
    expect(tickStep(1000, 8)).toBe(100)
    expect(tickStep(0.03, 6)).toBeCloseTo(0.005)
    expect(tickStep(7000, 4)).toBe(2000)
  })

  it('lists ticks on whole multiples of the step inside the range', () => {
    expect(ticks(-10, 10, 10)).toEqual([-10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 10])
    expect(ticks(0.1, 1.3, 6)).toEqual([0.2, 0.4, 0.6, 0.8, 1, 1.2])
  })
})

describe('tick labels', () => {
  it('writes as many decimals as the step needs, with a true minus sign', () => {
    expect(formatTick(0.5, 0.5)).toBe('0.5')
    expect(formatTick(-2, 0.5)).toBe('−2')
    expect(formatTick(-0, 1)).toBe('0')
    expect(formatTick(0.30000000000000004, 0.1)).toBe('0.3')
    expect(formatTick(2000, 1000)).toBe('2000')
  })

  it('switches to powers of ten for very large or very small values', () => {
    expect(formatTick(2e7, 1e7)).toBe('2×10⁷')
    expect(formatTick(-5e-6, 5e-6)).toBe('−5×10⁻⁶')
  })
})

describe('view transforms', () => {
  const view = { xMin: -10, xMax: 10, yMin: -5, yMax: 5 }
  const size = { width: 400, height: 200 }

  it('maps data to screen with y growing upwards, and back', () => {
    expect(toScreen(view, size, 0, 0)).toEqual([200, 100])
    expect(toScreen(view, size, -10, 5)).toEqual([0, 0])
    expect(toScreen(view, size, 10, -5)).toEqual([400, 200])
    expect(toData(view, size, 300, 50)).toEqual([5, 2.5])
  })

  it('drags the content with the pointer', () => {
    // Dragging right by a quarter of the width shows what was to the left.
    expect(panView(view, size, 100, 0)).toEqual({ xMin: -15, xMax: 5, yMin: -5, yMax: 5 })
    // Dragging down shows what was above.
    expect(panView(view, size, 0, 100)).toEqual({ xMin: -10, xMax: 10, yMin: 0, yMax: 10 })
  })

  it('zooms about the given screen point, which stays put', () => {
    const zoomed = zoomView(view, size, 2, 300, 50)
    expect(zoomed).toEqual({ xMin: -2.5, xMax: 7.5, yMin: -1.25, yMax: 3.75 })
    expect(toData(zoomed, size, 300, 50)).toEqual(toData(view, size, 300, 50))
    expect(zoomView(view, size, 0.5, 200, 100)).toEqual({ xMin: -20, xMax: 20, yMin: -10, yMax: 10 })
  })
})

describe('curve sampling', () => {
  const view = { xMin: -5, xMax: 5, yMin: -5, yMax: 5 }
  const xs = (segment) => segment.map(([x]) => x)

  it('draws a continuous curve as one segment across the whole width', () => {
    const segments = sampleCurve((x) => x * x, view, 200)
    expect(segments).toHaveLength(1)
    expect(segments[0][0]).toEqual([-5, 25])
    expect(segments[0].at(-1)).toEqual([5, 25])
  })

  it('keeps a steep but continuous curve in one piece', () => {
    expect(sampleCurve((x) => x ** 3, { xMin: -10, xMax: 10, yMin: -1, yMax: 1 }, 200)).toHaveLength(1)
  })

  it('breaks tan at its poles and runs each branch off the edge of the chart', () => {
    const segments = sampleCurve(Math.tan, { ...view, xMin: -3, xMax: 3 }, 300)
    expect(segments).toHaveLength(3)
    for (const pole of [-Math.PI / 2, Math.PI / 2]) {
      for (const segment of segments) {
        const [first, last] = [xs(segment)[0], xs(segment).at(-1)]
        expect(first < pole && pole < last).toBe(false)
      }
    }
    expect(segments[0].at(-1)[1]).toBeGreaterThan(1000)
    expect(segments[1][0][1]).toBeLessThan(-1000)
    expect(segments[1].at(-1)[1]).toBeGreaterThan(1000)
  })

  it('breaks 1/x either side of zero', () => {
    const segments = sampleCurve((x) => 1 / x, view, 200)
    expect(segments).toHaveLength(2)
    expect(xs(segments[0]).every((x) => x < 0)).toBe(true)
    expect(xs(segments[1]).every((x) => x > 0)).toBe(true)
  })

  it('skips where the function is undefined and runs up to the edge of its domain', () => {
    const ln = sampleCurve(Math.log, view, 200)
    expect(ln).toHaveLength(1)
    expect(ln[0][0][0]).toBeGreaterThan(0)
    expect(ln[0][0][0]).toBeLessThan(0.001)
    const root = sampleCurve(Math.sqrt, view, 200)
    expect(root[0][0][0]).toBeCloseTo(0, 3)
    expect(root[0][0][1]).toBeLessThan(0.05)
  })

  it('treats a throwing function as undefined there', () => {
    const picky = (x) => {
      if (x < 0) throw new Error('no')
      return x
    }
    const segments = sampleCurve(picky, view, 100)
    expect(segments).toHaveLength(1)
    expect(xs(segments[0]).every((x) => x >= 0)).toBe(true)
    expect(sampleCurve(() => NaN, view, 100)).toEqual([])
  })
})

describe('auto-framing', () => {
  it('shows x from −10 to 10 by default and fits sin(x) snugly', () => {
    const view = frameFor([Math.sin])
    expect([view.xMin, view.xMax]).toEqual([-10, 10])
    expect(view.yMin).toBeLessThan(-1)
    expect(view.yMin).toBeGreaterThan(-1.5)
    expect(view.yMax).toBeGreaterThan(1)
    expect(view.yMax).toBeLessThan(1.5)
  })

  it('fits the whole of x² including its vertex', () => {
    const view = frameFor([(x) => x * x])
    expect(view.yMin).toBeLessThan(0)
    expect(view.yMin).toBeGreaterThan(-20)
    expect(view.yMax).toBeGreaterThanOrEqual(100)
    expect(view.yMax).toBeLessThan(130)
  })

  it('frames the shape of tan rather than its poles', () => {
    const view = frameFor([Math.tan])
    expect(view.yMax).toBeLessThan(50)
    expect(view.yMin).toBeGreaterThan(-50)
  })

  it('fits every curve, skips empty rows and honours a given x range', () => {
    const view = frameFor([null, Math.sin, (x) => x + 5], { xMin: 0, xMax: 4 })
    expect([view.xMin, view.xMax]).toEqual([0, 4])
    expect(view.yMin).toBeLessThan(-0.7)
    expect(view.yMax).toBeGreaterThan(9)
  })

  it('gives a flat line some height and falls back to a square view with nothing to fit', () => {
    const flat = frameFor([() => 3])
    expect(flat.yMin).toBeLessThan(3)
    expect(flat.yMax).toBeGreaterThan(3)
    expect(frameFor([() => NaN])).toEqual({ xMin: -10, xMax: 10, yMin: -10, yMax: 10 })
    expect(frameFor([])).toEqual({ xMin: -10, xMax: 10, yMin: -10, yMax: 10 })
  })
})

describe('reading a point', () => {
  const view = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 }
  const size = { width: 400, height: 400 }
  const tap = (x, y) => toScreen(view, size, x, y)

  it('picks the curve nearest the tap and returns a point on it', () => {
    const curves = [Math.sin, (x) => x * x]
    const onParabola = nearestPoint(curves, view, size, ...tap(2, 4.3))
    expect(onParabola.index).toBe(1)
    expect(onParabola.x).toBeCloseTo(2, 0)
    expect(onParabola.y).toBe(onParabola.x ** 2)
    const onSine = nearestPoint(curves, view, size, ...tap(5, -0.5))
    expect(onSine.index).toBe(0)
    expect(onSine.y).toBe(Math.sin(onSine.x))
    expect(onSine.x).toBeCloseTo(5, 0)
  })

  it('measures distance on screen, so a steep curve beside the tap still wins', () => {
    const steep = { xMin: -2, xMax: 2, yMin: -2, yMax: 2 }
    const hit = nearestPoint([null, (x) => 10 * x], steep, size, ...toScreen(steep, size, 0.25, 1.5))
    expect(hit.index).toBe(1)
    expect(hit.x).toBeCloseTo(0.15, 1)
  })

  it('reads nothing when no curve passes near the tap', () => {
    expect(nearestPoint([Math.sin], view, size, ...tap(0, 8))).toBeNull()
    expect(nearestPoint([() => NaN], view, size, ...tap(0, 0))).toBeNull()
  })
})

describe('theme colours', () => {
  // Host tokens as the app sends them (src/assets/css/main.css, light).
  const LIGHT = {
    '--theme-foreground': 'rgb(23, 25, 35)',
    '--theme-muted-foreground': 'rgb(75, 85, 99)',
    '--theme-card': 'rgb(255, 255, 255)',
    '--theme-border': 'rgb(209, 211, 216)',
    '--theme-primary': 'rgb(79, 70, 229)',
    '--theme-error': 'rgb(220, 38, 38)',
    '--theme-success': 'rgb(34, 197, 94)',
    '--theme-warning': 'rgb(245, 158, 11)',
  }

  it('paints from the host tokens, one distinct colour per curve', () => {
    const colours = chartColors((name) => LIGHT[name] ?? '')
    expect(colours.curves).toEqual([
      'rgb(79, 70, 229)',
      'rgb(220, 38, 38)',
      'rgb(34, 197, 94)',
      'rgb(245, 158, 11)',
    ])
    expect(colours.grid).toBe('rgb(209, 211, 216)')
    expect(colours.text).toBe('rgb(75, 85, 99)')
    expect(colours.axis).toBe('rgb(75, 85, 99)')
    expect(colours.label).toBe('rgb(23, 25, 35)')
    expect(colours.labelBackground).toBe('rgb(255, 255, 255)')
  })

  it('falls back to its own light or dark palette outside the app', () => {
    const light = chartColors(() => '', false)
    const dark = chartColors(() => '', true)
    expect(light.curves).toHaveLength(4)
    expect(new Set(light.curves).size).toBe(4)
    expect(dark.label).not.toBe(light.label)
    expect(dark.labelBackground).not.toBe(light.labelBackground)
  })
})

describe('the chart on a page', () => {
  const SIZE = 400
  let canvas
  let chart

  // jsdom has no layout or 2D canvas: give the canvas a box and a context
  // that accepts every drawing call.
  function mount(options) {
    canvas = document.createElement('canvas')
    document.body.append(canvas)
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: SIZE, height: SIZE, right: SIZE, bottom: SIZE })
    const context = new Proxy({}, { get: (target, key) => (key in target ? target[key] : () => ({ width: 10 })) })
    canvas.getContext = () => context
    chart = createChart(canvas, options)
    return chart
  }

  function pointer(type, x, y, id = 1) {
    canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true }))
  }

  afterEach(() => {
    chart?.destroy()
    canvas?.remove()
  })

  it('frames itself on the first plot and keeps that view while the curves change', () => {
    mount()
    chart.setCurves([Math.sin])
    expect(chart.view).toEqual(frameFor([Math.sin]))
    chart.setCurves([Math.sin, (x) => x * x])
    expect(chart.view).toEqual(frameFor([Math.sin]))
  })

  it('draws sharply on high-density screens', () => {
    const before = window.devicePixelRatio
    window.devicePixelRatio = 2
    mount({ curves: [Math.sin] })
    expect([canvas.width, canvas.height]).toEqual([SIZE * 2, SIZE * 2])
    window.devicePixelRatio = before
  })

  it('moves with a drag and returns to the first view on reset', () => {
    mount({ curves: [Math.sin] })
    const start = chart.view
    pointer('pointerdown', 100, 100)
    pointer('pointermove', 150, 100)
    pointer('pointermove', 200, 100)
    pointer('pointerup', 200, 100)
    expect(chart.view).toEqual(panView(start, { width: SIZE, height: SIZE }, 100, 0))
    expect(chart.point).toBeNull()
    chart.reset()
    expect(chart.view).toEqual(start)
  })

  it('zooms with the wheel about the pointer', () => {
    mount({ view: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 }, curves: [Math.sin] })
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, clientX: 300, clientY: 100, cancelable: true }))
    const view = chart.view
    expect(view.xMax - view.xMin).toBeLessThan(20)
    expect(toData(view, { width: SIZE, height: SIZE }, 300, 100)[0]).toBeCloseTo(5)
    expect(toData(view, { width: SIZE, height: SIZE }, 300, 100)[1]).toBeCloseTo(5)
  })

  it('zooms in when two fingers spread apart', () => {
    mount({ view: { xMin: -10, xMax: 10, yMin: -10, yMax: 10 }, curves: [Math.sin] })
    pointer('pointerdown', 150, 200, 1)
    pointer('pointerdown', 250, 200, 2)
    pointer('pointermove', 100, 200, 1)
    pointer('pointermove', 300, 200, 2)
    pointer('pointerup', 100, 200, 1)
    pointer('pointerup', 300, 200, 2)
    const view = chart.view
    expect(view.xMax - view.xMin).toBeCloseTo(10)
    expect((view.xMin + view.xMax) / 2).toBeCloseTo(0)
  })

  it('reads the point on the nearest curve when tapped', () => {
    const seen = []
    const view = { xMin: -10, xMax: 10, yMin: -10, yMax: 10 }
    mount({ view, curves: [Math.sin, (x) => x * x], onPoint: (p) => seen.push(p) })
    const [px, py] = toScreen(view, { width: SIZE, height: SIZE }, 2, 4.2)
    pointer('pointerdown', px, py)
    pointer('pointerup', px, py)
    expect(chart.point.index).toBe(1)
    expect(chart.point.y).toBe(chart.point.x ** 2)
    expect(seen).toEqual([chart.point])
  })

  it('treats an author-set view as the one Reset returns to', () => {
    mount({ curves: [Math.sin] })
    const authored = { xMin: 0, xMax: 6, yMin: -2, yMax: 2 }
    chart.setView(authored)
    pointer('pointerdown', 100, 100)
    pointer('pointermove', 300, 300)
    pointer('pointerup', 300, 300)
    expect(chart.view).not.toEqual(authored)
    chart.reset()
    expect(chart.view).toEqual(authored)
  })
})
