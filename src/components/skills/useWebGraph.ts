import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch, type ComputedRef, type Ref } from 'vue'
import { motionDuration, useMotion } from '@/composables/useMotion'
import { compareIds, type AtlasModel, type AtlasNode } from '@/utils/skillAtlas'
import type { AtlasCamera } from '@/utils/skillAtlasView'
import { atlasFieldColor } from './atlasPresentation'
import { continueWebLayout, webDotRadius, webNamePlaces, webNearestInDirection, webNearestTo, type WebDirection, type WebGraph, type WebNamePlace, type WebPoint } from '@/utils/webGeometry'

// Camera and drawing constants. Positions and dot radii are layout units; the
// camera's zoom is screen pixels per layout unit. Lines, arrowheads and names
// keep their size on screen at any zoom.
//
// The camera never re-renders or restyles the dots. Dots and lines are drawn
// in SVG in layout units, as a few paths, inside groups scaled by the zoom
// (strokes do not scale), and the pan is one transform on the graph's
// layers: a pan or zoom changes one or two transforms. Each dot also has a
// transparent button, for the pointer, keyboard focus and assistive
// technology; after a zoom the buttons are moved in small batches when the
// main thread is idle, and the pointer finds dots by position, so a button
// still on its way never takes a click. Only the names, which are few and
// placed in screen pixels, and the arrowheads follow the camera through a
// render.
/** The camera's zoom range. */
export const WEB_MIN_ZOOM = 0.2
export const WEB_MAX_ZOOM = 6
/** Past this zoom every shown dot carries its name. */
export const WEB_NAMES_ZOOM = 2
/** Room left around what a fitted camera shows, in pixels, in the full and the compact graph. */
export const WEB_FIT_PADDING = 36
/** Room left in the full graph when every shown dot carries its name: half the widest name, so names at the edge are not cut off. */
export const WEB_NAMED_FIT_PADDING = 84
export const WEB_COMPACT_FIT_PADDING = 14
/** A fitted camera never frames less than this many layout units, so one dot is not blown up. */
export const WEB_MIN_FIT_EXTENT = 160
/** Size of the graph before it is measured (and in tests), in pixels. */
export const WEB_DEFAULT_SIZE = { width: 800, height: 520 }
export const WEB_COMPACT_DEFAULT_SIZE = { width: 260, height: 200 }
/** Smallest dot drawn in the full and the compact graph, in pixels. */
export const WEB_DOT_MIN_PIXELS = 4
export const WEB_COMPACT_DOT_MIN_PIXELS = 6
/**
 * Pointer target around a dot, in pixels on each side, so the smallest
 * target is 14 pixels. The dot's skin fills its box less this on each side
 * (match WebGraphDot's styles), so a zoom resizes one element per dot.
 */
export const WEB_HIT_PADDING = 5
/** A press that moves this many pixels is a drag, not a click. */
export const WEB_DRAG_THRESHOLD = 4
/** Zoom per pixel of wheel travel: one notch (about 100 pixels) zooms by about a fifth. */
export const WEB_WHEEL_RATE = 0.002
/** A trackpad pinch arrives as a wheel with Ctrl held and small deltas: it zooms this many times faster. */
export const WEB_PINCH_RATE = 10
/** Zoom of a double click on the background, as a factor. */
export const WEB_DOUBLE_CLICK_ZOOM = 1.6
/** Two taps this close together, in milliseconds and in pixels, are a double tap. */
export const WEB_DOUBLE_TAP_MS = 350
export const WEB_DOUBLE_TAP_PIXELS = 24
/** How far Shift with an arrow key pans, in pixels. */
export const WEB_KEY_PAN_PIXELS = 80
/** A dot that takes keyboard focus is brought at least this far inside the graph's edge, in pixels. */
export const WEB_FOCUS_MARGIN = 48
/** How long the camera holds still before the spare names are placed for it, in milliseconds. */
export const WEB_CALM_MS = 140
/** The most spare names shown, and the most dots tried for one. */
export const WEB_SPARE_NAMES = 60
export const WEB_SPARE_CANDIDATES = 240
/** Zoom of one press of a zoom button, as a factor. */
export const WEB_ZOOM_STEP = 1.25

/**
 * Names, in pixels, in the full and the compact graph (match WebGraphDot's
 * styles): type size, widest name and line height, and an estimate of a
 * character's width where a name cannot be measured.
 */
export const WEB_NAME = { fontPixels: 12, maxPixels: 160, linePixels: 18, charPixels: 6.8 } as const
export const WEB_COMPACT_NAME = { fontPixels: 10, maxPixels: 110, linePixels: 14, charPixels: 5.6 } as const
/** Weight of a name, and of the selected skill's name. */
export const WEB_NAME_WEIGHT = 550
export const WEB_SELECTED_NAME_WEIGHT = 650
/** Room added to a measured name for its outline. */
export const WEB_NAME_SLACK_PIXELS = 2
/** How far the selection ring reaches past a dot's edge (match WebGraphDot's ring). */
export const WEB_SELECTION_RING_PIXELS = 4

/** Length of an arrowhead, in pixels. */
export const WEB_ARROW_PIXELS = 7

export type WebDotState = 'earned' | 'ready-next' | 'ready'

/** One SVG path per emphasis: lines in the lit set, faded outside it (or outside a search), plain when nothing is lit. */
export interface WebLinePaths { plain: string; lit: string; faded: string }
/** Prerequisite lines, dotted relation lines and the arrowheads at the dependent end of prerequisite lines. */
export interface WebLines { prerequisites: WebLinePaths; relations: WebLinePaths; heads: WebLinePaths }

/** One dot: layout position and radius (layout units; `placeDots` places and sizes its element for the zoom), and how it reads now. */
export interface WebDot {
  node: AtlasNode
  id: string
  x: number
  y: number
  radius: number
  color: string
  state: WebDotState
  selected: boolean
  /** The one dot in the Tab order. */
  roving: boolean
  /** Outside the lit neighbourhood, or not matching the search or field focus. */
  faded: boolean
  /** Its name may show (see `WebName` for the names drawn). */
  labelled: boolean
}

/** One name as drawn, in layer pixels (the layers move with the pan): its dot's centre and diameter, and where the name sits. */
export interface WebName {
  id: string
  name: string
  left: number
  top: number
  dot: number
  /** The side of its dot, chosen so no two names overlap, */
  place: WebNamePlace
  /** and how many pixels further out than the usual gap. */
  offset: number
  selected: boolean
  faded: boolean
  /** A spare name: shown because there is room, and drawn quieter than a name that is lit. */
  quiet: boolean
}

/** Dots of one field, state and emphasis, as SVG path data in layout units: discs, and the round caps that keep them at least the smallest size on screen. */
export interface WebDotLayer {
  key: string
  color: string
  state: WebDotState
  faded: boolean
  discs: string
  caps: string
}

/** How many dot buttons are moved per idle task after a zoom. */
export const WEB_PLACE_BATCH = 200

/** What a Web graph draws and how; the component's props, read through a getter so the composable sees changes. */
export interface WebGraphInput {
  model: AtlasModel
  /** The model's Web graph, computed once per model by its owner (`webLayoutEntry`). */
  graph: WebGraph
  positions: ReadonlyMap<string, WebPoint>
  selectedId: string | null
  /** An explicit neighbourhood (the inspector's prerequisite or dependent focus) lit in place of the selection's. */
  focusIds: ReadonlySet<string> | null
  /** When set, dots outside it fade (search, field focus). */
  matchIds: ReadonlySet<string> | null
  /** When set, only these dots are drawn (narrowing, the sidebar subset). */
  shownIds: ReadonlySet<string> | null
  /** When set, a fitted camera frames these dots (field focus) rather than every shown one. */
  fitIds: ReadonlySet<string> | null
  /** Shown is the selection's surroundings: every shown dot is named and the selection lights nothing at rest. */
  narrowed: boolean
  names: boolean
  /**
   * With `names` off, name as many dots as fit without overlap once the
   * camera is still: Ready next and earned skills first, then the
   * best-connected. The full graph's resting state; off in the compact one.
   */
  spareNames?: boolean
  /** Dots named whatever the zoom, where they fit (search matches). */
  nameIds?: ReadonlySet<string> | null
  arrows: boolean
  related: boolean
  camera: AtlasCamera | null
  compact: boolean
  reducedMotion: boolean
}

export interface WebGraphEvents {
  select: (id: string | null) => void
  /** The hovered or keyboard-focused dot, for owners that follow it. */
  active?: (id: string | null) => void
  camera: (camera: AtlasCamera) => void
  drag: (positions: ReadonlyMap<string, WebPoint>) => void
  /** Open the skill: a double click on its dot, or Enter on the selected dot. Without it both select. */
  open?: (id: string) => void
  /** A double click on the background. Without it the graph zooms in about the pointer, as a map does. */
  openBackground?: () => void
  /** Fit what is shown (the 0 key). Without it the graph moves its own camera to the fit. */
  fit?: () => void
}

export function clampZoom(zoom: number): number {
  return Math.min(WEB_MAX_ZOOM, Math.max(WEB_MIN_ZOOM, zoom))
}

/** The camera that frames these points in a box of this many pixels. */
export function webFitCamera(points: Iterable<WebPoint>, width: number, height: number, padding: number): AtlasCamera {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const point of points) {
    minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x)
    minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y)
  }
  if (minX > maxX) return { x: 0, y: 0, zoom: 1 }
  const spanX = Math.max(maxX - minX, WEB_MIN_FIT_EXTENT), spanY = Math.max(maxY - minY, WEB_MIN_FIT_EXTENT)
  const zoom = clampZoom(Math.min(Math.max(1, width - 2 * padding) / spanX, Math.max(1, height - 2 * padding) / spanY))
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, zoom }
}

/**
 * The Web graph's geometry, emphasis and interaction, shared by the Web graph
 * component and by the explorer's own node layer, so the two cannot drift
 * apart. `root` is the element that holds the dots (each carries
 * `data-skill`) and takes the pointer, wheel, key and focus handlers.
 * `layers` are the elements the pan moves; the dots, lines and names inside
 * them sit at their layout position times the zoom.
 */
export function useWebGraph(source: () => WebGraphInput, events: WebGraphEvents, root: Readonly<Ref<HTMLElement | undefined>>,
  layers: () => readonly (Element | null | undefined)[]) {
  // The owner's getter builds a new object on every call, so it is read once
  // per change of the owner's state, never once per dot or per frame.
  const current = computed(source)
  // Each input is read through a computed of its own, so a change to one (the
  // camera, above all) re-runs only what reads that one: a published pan or
  // zoom must not recompute the dots.
  const fields: { [K in keyof WebGraphInput]?: ComputedRef<WebGraphInput[K]> } = {}
  function field<K extends keyof WebGraphInput>(key: K): WebGraphInput[K] {
    let ref = fields[key] as ComputedRef<WebGraphInput[K]> | undefined
    if (!ref) { ref = computed(() => current.value[key]); (fields as Record<K, ComputedRef<WebGraphInput[K]>>)[key] = ref }
    return ref.value
  }
  const { reduced: systemReduced } = useMotion()
  const motionReduced = computed(() => field('reducedMotion') || systemReduced.value)
  const model = computed(() => field('model'))
  const graph = computed(() => field('graph'))

  // Size: measured from the root, with a default until then. The root may
  // come and go (the explorer draws its map only in some views), so it is
  // watched rather than read once at mount.
  const measured = ref<{ width: number; height: number } | null>(null)
  const size = computed(() => measured.value ?? (field('compact') ? WEB_COMPACT_DEFAULT_SIZE : WEB_DEFAULT_SIZE))
  let observer: ResizeObserver | undefined
  onMounted(() => {
    watch(root, element => {
      observer?.disconnect()
      observer = undefined
      if (!element || typeof ResizeObserver === 'undefined') return
      observer = new ResizeObserver(entries => {
        const box = entries[0]?.contentRect
        if (box && box.width > 0 && box.height > 0) measured.value = { width: box.width, height: box.height }
      })
      observer.observe(element)
    }, { immediate: true, flush: 'post' })
  })
  onBeforeUnmount(() => observer?.disconnect())

  /** Positions during a live drag, until the owner's catch up through the drag event and the run stops. */
  const working = shallowRef<ReadonlyMap<string, WebPoint> | null>(null)
  const positions = computed(() => working.value ?? field('positions'))
  /** Every dot drawn, in model order. */
  const shownNodes = computed(() => {
    const shown = field('shownIds')
    return model.value.nodes.filter(node => positions.value.has(node.skill.id) && (!shown || shown.has(node.skill.id)))
  })
  const shownSet = computed(() => new Set(shownNodes.value.map(node => node.skill.id)))

  // Camera: the owner's, or the camera that fits what is shown.
  const fitCamera = computed(() => {
    const fit = field('fitIds')
    const ids = fit && [...fit].some(id => shownSet.value.has(id)) ? [...fit].filter(id => shownSet.value.has(id)) : [...shownSet.value]
    const points = ids.flatMap(id => { const point = positions.value.get(id); return point ? [point] : [] })
    const compact = field('compact'), names = field('names'), narrowed = field('narrowed')
    return webFitCamera(points, size.value.width, size.value.height, compact ? WEB_COMPACT_FIT_PADDING : names || narrowed ? WEB_NAMED_FIT_PADDING : WEB_FIT_PADDING)
  })
  /** A camera this graph moved to and has emitted, until the owner's camera changes. */
  const localCamera = shallowRef<AtlasCamera | null>(null)
  watch(() => field('camera'), () => { localCamera.value = null })
  const camera = computed<AtlasCamera>(() => localCamera.value ?? field('camera') ?? fitCamera.value)
  function setCamera(next: AtlasCamera): void {
    localCamera.value = next
    events.camera(next)
  }
  /** Where layout point 0, 0 sits on screen: the pan the layers are moved by. */
  const pan = computed(() => {
    const at = camera.value
    return { x: size.value.width / 2 - at.x * at.zoom, y: size.value.height / 2 - at.y * at.zoom }
  })
  /** The layers, as one value that changes only when one of them does. */
  const layerList = computed(() => layers())
  /** The pan on each layer, set directly, so a pan renders nothing. */
  watch([layerList, pan], () => {
    const { x, y } = pan.value
    for (const layer of layerList.value) if (layer instanceof HTMLElement || layer instanceof SVGElement) layer.style.transform = `translate(${x}px, ${y}px)`
  }, { flush: 'sync', immediate: true })
  /** A dot's diameter on screen, in pixels: the size its styles give it. */
  function dotPixels(radius: number): number {
    return Math.max(field('compact') ? WEB_COMPACT_DOT_MIN_PIXELS : WEB_DOT_MIN_PIXELS, radius * 2 * camera.value.zoom)
  }

  // Keyboard roving: one dot is in the Tab order.
  const activeId = ref<string | null>(null)
  const rovingId = computed(() => {
    const selected = field('selectedId')
    if (activeId.value && shownSet.value.has(activeId.value)) return activeId.value
    if (selected && shownSet.value.has(selected)) return selected
    // The middle of what a fitted camera shows, so a pan or zoom never moves the Tab stop.
    return webNearestTo({ x: fitCamera.value.x, y: fitCamera.value.y }, positions.value, shownSet.value)
  })
  watch(() => field('selectedId'), () => { activeId.value = null })

  // Emphasis. Hover, and focus that arrived by keyboard, light a dot's
  // one-step neighbourhood while they last; selection keeps it.
  const hoverId = ref<string | null>(null)
  const focusedId = ref<string | null>(null)
  /** Focus counts only when it came from the keyboard: a click focuses its dot, and selection already lights it. */
  const keyboardFocus = ref(false)
  let pressing = false
  const transientId = computed(() => hoverId.value ?? (keyboardFocus.value ? focusedId.value : null))
  watch(transientId, id => events.active?.(id))
  /** A shown skill and the shown skills one step away: prerequisites, dependents and, with Related on, relations. */
  function neighbourhood(id: string): Set<string> {
    const ids = new Set<string>()
    const node = model.value.nodeById.get(id)
    if (!node || !shownSet.value.has(id)) return ids
    ids.add(id)
    const steps = [...node.prerequisites, ...node.dependents, ...(field('related') ? node.relations : [])]
    for (const step of steps) if (shownSet.value.has(step.skillId)) ids.add(step.skillId)
    return ids
  }
  /** Dots whose names show at any zoom: the selected and the hovered or focused dot, and their neighbours. */
  const namedIds = computed(() => {
    const selected = field('selectedId'), extra = field('nameIds')
    return new Set([...(selected ? neighbourhood(selected) : []), ...transientIds.value, ...(extra ? [...extra].filter(id => shownSet.value.has(id)) : [])])
  })
  /**
   * The lit set; empty when nothing is lit, so nothing fades. Narrowed, the
   * graph already shows only the selection's surroundings, so the selection
   * keeps nothing lit and only hover, keyboard focus or the inspector's focus
   * light a part of it.
   */
  const keptIds = computed(() => {
    const focus = field('focusIds'), selected = field('selectedId'), narrowed = field('narrowed')
    return new Set(focus && focus.size > 0 ? [...focus].filter(id => shownSet.value.has(id)) : selected && !narrowed ? [...neighbourhood(selected)] : [])
  })
  const transientIds = computed(() => transientId.value ? neighbourhood(transientId.value) : new Set<string>())
  const litIds = computed(() => new Set([...keptIds.value, ...transientIds.value]))
  function fadedByMatch(id: string): boolean {
    const matches = field('matchIds')
    return matches !== null && !matches.has(id) && id !== field('selectedId')
  }
  /**
   * Hover and keyboard focus show only what they light. At rest a search or
   * field focus decides: every match shows, whatever is selected, so a match
   * is never hidden by the selection's own emphasis.
   */
  function faded(id: string): boolean {
    if (transientIds.value.size > 0) return !litIds.value.has(id)
    if (field('matchIds')) return fadedByMatch(id) && !keptIds.value.has(id)
    return keptIds.value.size > 0 && !keptIds.value.has(id)
  }

  function radiusOf(node: AtlasNode): number {
    // An earned skill whose level is unavailable takes the base size, filled.
    return webDotRadius(node.status === 'earned' ? node.earnedBloom?.rank : null)
  }
  /** Every shown dot is named: with the Names toggle, narrowed, or zoomed in past the threshold. */
  const everyName = computed(() => field('names') || field('narrowed') || camera.value.zoom >= WEB_NAMES_ZOOM)
  const dots = computed<WebDot[]>(() => {
    const selected = field('selectedId')
    return shownNodes.value.map((node): WebDot => {
      const id = node.skill.id, point = positions.value.get(id)!
      return {
        node, id, x: point.x, y: point.y, radius: radiusOf(node),
        color: atlasFieldColor(model.value.fieldById.get(node.fieldId) ?? { id: node.fieldId, slot: null }),
        state: node.status === 'earned' ? 'earned' : node.readyNext ? 'ready-next' : 'ready',
        selected: id === selected, roving: id === rovingId.value, faded: faded(id),
        labelled: everyName.value || namedIds.value.has(id),
      }
    })
  })

  // Name sizes. Names are measured in the page's font where the browser can
  // (cached per font and name), and estimated where it cannot, as in tests.
  let measureContext: OffscreenCanvasRenderingContext2D | null | undefined
  const nameWidths = new Map<string, number>()
  function nameWidth(name: string, selected: boolean): number {
    const compact = field('compact'), style = compact ? WEB_COMPACT_NAME : WEB_NAME
    if (measureContext === undefined) measureContext = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(1, 1).getContext('2d') : null
    const family = measureContext && root.value ? getComputedStyle(root.value).fontFamily : ''
    const font = `${selected ? WEB_SELECTED_NAME_WEIGHT : WEB_NAME_WEIGHT} ${style.fontPixels}px ${family || 'sans-serif'}`
    const key = `${font}\u0000${name}`
    let width = nameWidths.get(key)
    if (width === undefined) {
      if (measureContext) { measureContext.font = font; width = measureContext.measureText(name).width + WEB_NAME_SLACK_PIXELS }
      else width = name.length * style.charPixels + WEB_NAME_SLACK_PIXELS
      nameWidths.set(key, width)
    }
    return Math.min(style.maxPixels, width)
  }
  // Dots as SVG paths, grouped by field colour, state and emphasis, in layout
  // units: a pan or zoom never rebuilds them. A disc has the dot's radius and
  // scales with the zoom; a zero-length round-capped stroke at its centre,
  // which does not scale, keeps it at least the smallest size on screen.
  const n2 = (value: number) => value.toFixed(2)
  function disc(dot: WebDot): string {
    const r = dot.radius
    return `M ${n2(dot.x - r)} ${n2(dot.y)} a ${n2(r)} ${n2(r)} 0 1 0 ${n2(2 * r)} 0 a ${n2(r)} ${n2(r)} 0 1 0 ${n2(-2 * r)} 0 Z`
  }
  const cap = (dot: WebDot) => `M ${n2(dot.x)} ${n2(dot.y)} h 0`
  const dotLayers = computed<WebDotLayer[]>(() => {
    const layers = new Map<string, WebDotLayer & { discList: string[]; capList: string[] }>()
    for (const dot of dots.value) {
      const key = `${dot.color}|${dot.state}|${dot.faded ? 1 : 0}`
      let layer = layers.get(key)
      if (!layer) layers.set(key, layer = { key, color: dot.color, state: dot.state, faded: dot.faded, discs: '', caps: '', discList: [], capList: [] })
      layer.discList.push(disc(dot))
      layer.capList.push(cap(dot))
    }
    return [...layers.values()].map(({ discList, capList, ...layer }) => ({ ...layer, discs: discList.join(' '), caps: capList.join(' ') }))
  })
  /** The selected dot, drawn again on top with its selection ring. */
  const selectedDot = computed(() => {
    const dot = dots.value.find(item => item.selected)
    return dot ? { dot, disc: disc(dot), cap: cap(dot) } : null
  })

  /**
   * Places and sizes each dot's button for the zoom, in layer pixels: an SVG
   * `foreignObject`'s geometry attributes, or an HTML element's transform and
   * size. The owner's templates bind none of these. After a render every
   * button is placed at once; after a zoom alone they are placed in batches
   * of `WEB_PLACE_BATCH`, one task per frame, because the drawn dots already
   * follow the zoom and the pointer finds dots by position.
   */
  /** What was last written to each element, so a write that changes nothing (most dots sit at the smallest size when zoomed out) is skipped. */
  let placed = new WeakMap<Element, { x: string; y: string; hit: string }>()
  let placedIn: HTMLElement | undefined
  let pending: WebDot[] = []
  let pendingZoom = 1
  let batchTimer: ReturnType<typeof setTimeout> | undefined
  /** One batch per frame: a task after the next frame, so the frames between restyle one batch each. */
  function nextBatch(): void {
    batchTimer = setTimeout(() => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { batchTimer = setTimeout(placeBatch, 0) })
      else placeBatch()
    }, 0)
  }
  function placeOne(node: Element, dot: WebDot, zoom: number): void {
    const hitPixels = dotPixels(dot.radius) + 2 * WEB_HIT_PADDING
    const next = { x: (dot.x * zoom - hitPixels / 2).toFixed(1), y: (dot.y * zoom - hitPixels / 2).toFixed(1), hit: hitPixels.toFixed(1) }
    const last = placed.get(node)
    if (node instanceof SVGElement) {
      if (last?.x !== next.x) node.setAttribute('x', next.x)
      if (last?.y !== next.y) node.setAttribute('y', next.y)
      if (last?.hit !== next.hit) { node.setAttribute('width', next.hit); node.setAttribute('height', next.hit) }
    } else if (node instanceof HTMLElement) {
      if (last?.x !== next.x || last.y !== next.y) node.style.transform = `translate(${next.x}px, ${next.y}px)`
      if (last?.hit !== next.hit) node.style.width = node.style.height = `${next.hit}px`
    }
    placed.set(node, next)
  }
  function dotNodes(): Map<string, Element> {
    const nodes = new Map<string, Element>()
    for (const node of root.value?.querySelectorAll('[data-skill]') ?? []) if (node instanceof HTMLElement || node instanceof SVGElement) nodes.set(node.dataset.skill ?? '', node)
    return nodes
  }
  function cancelBatches(): void {
    if (batchTimer !== undefined) clearTimeout(batchTimer)
    batchTimer = undefined
    pending = []
  }
  function placeBatch(count = WEB_PLACE_BATCH): void {
    batchTimer = undefined
    const nodes = dotNodes()
    for (const dot of pending.splice(0, count)) { const node = nodes.get(dot.id); if (node) placeOne(node, dot, pendingZoom) }
    if (pending.length) nextBatch()
  }
  /** Moves every button still waiting after a zoom, now: before an owner measures them. */
  function flushPlacement(): void {
    if (batchTimer !== undefined) clearTimeout(batchTimer)
    placeBatch(Infinity)
  }
  /** Places every button now: after a render, and before an owner measures them (such as a view switch). */
  function placeAll(): void {
    cancelBatches()
    const element = root.value
    // A root that went and came back (the explorer leaving Web and returning)
    // had its nodes' attributes reset by the other views: write them all again.
    if (element !== placedIn) { placed = new WeakMap(); placedIn = element }
    if (!element) return
    const nodes = dotNodes(), { zoom } = camera.value
    for (const dot of dots.value) { const node = nodes.get(dot.id); if (node) placeOne(node, dot, zoom) }
  }
  /** The zoom on the scaled groups (dots and lines), set directly, so a zoom renders and restyles no dot. */
  function scaleGroups(): void {
    const { zoom } = camera.value
    for (const layer of layerList.value) for (const group of layer?.querySelectorAll<SVGGElement>('.web-scaled') ?? []) group.style.transform = `scale(${zoom})`
  }
  const zoom = computed(() => camera.value.zoom)
  const compactFlag = computed(() => field('compact'))
  // A render (new dots, a new root or layer) places every button at once.
  watch([root, layerList, dots, compactFlag], () => { scaleGroups(); placeAll() }, { flush: 'post' })
  // A zoom alone scales the drawing at once and moves the buttons in batches.
  watch(zoom, () => {
    scaleGroups()
    if (!root.value) return
    pending = [...dots.value]
    pendingZoom = zoom.value
    if (batchTimer === undefined) nextBatch()
  }, { flush: 'post' })
  onBeforeUnmount(cancelBatches)

  const NO_NAMES: readonly WebName[] = Object.freeze([])
  /** Where layout point 0, 0 sits on screen for a camera. */
  function panFor(at: AtlasCamera): WebPoint {
    return { x: size.value.width / 2 - at.x * at.zoom, y: size.value.height / 2 - at.y * at.zoom }
  }
  // Spare names go to the dots a learner most likely looks for: what can be
  // started next, then what is earned (largest first), then the best-connected.
  const dotById = computed(() => new Map(dots.value.map(dot => [dot.id, dot])))
  const spareOrder = computed(() => {
    const degree = new Map<string, number>()
    for (const link of graph.value.prerequisites) for (const id of [link.prerequisite, link.skill]) degree.set(id, (degree.get(id) ?? 0) + 1)
    const rank = (node: AtlasNode) => node.status === 'earned' ? 1 : node.readyNext ? 0 : 2
    return [...shownNodes.value].sort((a, b) => rank(a) - rank(b) || radiusOf(b) - radiusOf(a) ||
      (degree.get(b.skill.id) ?? 0) - (degree.get(a.skill.id) ?? 0) || compareIds(a.skill.id, b.skill.id)).map(node => node.skill.id)
  })
  /**
   * Places the names for a camera, on screen, so that no two overlap: the
   * selected and the hovered or focused dot first, then their neighbours,
   * then larger dots. A name with no free side moves further out from its
   * dot; in the compact graph a neighbour's name is left out instead, while
   * the hovered and selected names always show. Names of dots off screen are
   * not drawn. With `spare`, the dots that carry no name yet are tried after
   * those, in `spareOrder`, and named only where a name is free at its dot.
   */
  function placeNames(at: AtlasCamera, spare: boolean): { lit: WebName[]; spare: WebName[] } {
    const compact = field('compact'), transient = transientId.value, { width, height } = size.value, { zoom } = at, origin = panFor(at)
    const style = compact ? WEB_COMPACT_NAME : WEB_NAME
    const pixels = (dot: WebDot) => Math.max(compact ? WEB_COMPACT_DOT_MIN_PIXELS : WEB_DOT_MIN_PIXELS, dot.radius * 2 * zoom)
    const screen = (dot: WebDot) => ({ x: dot.x * zoom + origin.x, y: dot.y * zoom + origin.y })
    const near = (point: WebPoint) => point.x > -style.maxPixels && point.x < width + style.maxPixels && point.y > -style.linePixels * 2 && point.y < height + style.linePixels * 2
    const onScreen = (point: WebPoint) => point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height
    // The selection ring reaches past the selected dot; names keep clear of it.
    const radius = (dot: WebDot) => pixels(dot) / 2 + (dot.selected ? WEB_SELECTION_RING_PIXELS : 0)
    const rank = (dot: WebDot) => dot.selected ? 0 : dot.id === transient ? 1 : namedIds.value.has(dot.id) ? 2 : 3
    const named = dots.value.filter(dot => dot.labelled && near(screen(dot)))
    named.sort((a, b) => rank(a) - rank(b) || b.radius - a.radius || compareIds(a.id, b.id))
    const tried: WebDot[] = []
    if (spare) {
      const taken = new Set(named.map(dot => dot.id))
      for (const id of spareOrder.value) {
        const dot = dotById.value.get(id)
        if (!dot || dot.faded || taken.has(id) || !onScreen(screen(dot))) continue
        tried.push(dot)
        if (tried.length >= WEB_SPARE_CANDIDATES) break
      }
    }
    if (!named.length && !tried.length) return { lit: [], spare: [] }
    const label = (dot: WebDot) => ({ ...screen(dot), id: dot.id, radius: radius(dot), height: style.linePixels, width: nameWidth(dot.node.skill.name, dot.selected) })
    const places = webNamePlaces([
      ...named.map(dot => ({ ...label(dot), optional: !everyName.value && !dot.selected && dot.id !== transient })),
      ...tried.map(dot => ({ ...label(dot), spare: true })),
    ], { obstacles: dots.value.flatMap(dot => { const point = screen(dot); return near(point) ? [{ ...point, radius: radius(dot), firm: dot.selected }] : [] }), compact,
      bounds: { left: 0, top: 0, right: width, bottom: height } })
    const drawn = (list: readonly WebDot[], quiet: boolean) => list.flatMap((dot): WebName[] => {
      const placement = places.get(dot.id)
      if (!placement) return []
      return [{ id: dot.id, name: dot.node.skill.name, left: dot.x * zoom, top: dot.y * zoom, dot: pixels(dot), place: placement.place,
        offset: placement.offset + (dot.selected ? WEB_SELECTION_RING_PIXELS : 0), selected: dot.selected, faded: dot.faded, quiet }]
    })
    return { lit: drawn(named, false), spare: drawn(tried, true).slice(0, WEB_SPARE_NAMES) }
  }
  /** The names that are lit, selected or switched on: they follow the camera as it moves. */
  const litNames = computed<readonly WebName[]>(() => {
    if (!dots.value.some(dot => dot.labelled)) return NO_NAMES
    const { lit } = placeNames(camera.value, false)
    return lit.length ? lit : NO_NAMES
  })
  // Spare names wait for the camera to hold still, so a pan or zoom never
  // places them: they are placed once for the camera at rest, stay with their
  // dots through a pan, and go while the zoom changes.
  const calmCamera = shallowRef<AtlasCamera | null>(null)
  let calmTimer: ReturnType<typeof setTimeout> | undefined
  watch([camera, () => field('spareNames') === true && !field('compact')], ([at, wanted]) => {
    if (calmTimer !== undefined) clearTimeout(calmTimer)
    calmTimer = undefined
    // A graph that shows no spare names keeps no timer.
    if (!wanted) { calmCamera.value = null; return }
    calmTimer = setTimeout(() => { calmTimer = undefined; calmCamera.value = at }, WEB_CALM_MS)
  }, { immediate: true })
  onBeforeUnmount(() => { if (calmTimer !== undefined) clearTimeout(calmTimer) })
  const spareNames = computed<readonly WebName[]>(() => {
    const calm = calmCamera.value
    // Not while a dot is dragged: its neighbours move every frame.
    if (!calm || !field('spareNames') || field('compact') || everyName.value || working.value) return NO_NAMES
    const { spare } = placeNames(calm, true)
    return spare.length ? spare : NO_NAMES
  })
  const names = computed<readonly WebName[]>(() => {
    const lit = litNames.value, calm = calmCamera.value
    const spare = calm && calm.zoom === zoom.value ? spareNames.value : NO_NAMES
    return spare.length ? [...lit, ...spare] : lit
  })

  // Lines run between dot centres in layout units, under the dots, inside a
  // group the owner scales by the zoom with non-scaling strokes, so they keep
  // their width on screen and a pan or zoom never rebuilds them. Arrowheads
  // sit at the dependent dot's edge and keep their size on screen, so they
  // follow the zoom; only lit ones are drawn unless Arrows is on.
  const linePaths = computed(() => {
    const byId = new Map(dots.value.map(dot => [dot.id, dot]))
    const lit = litIds.value
    const out = { prerequisites: { plain: [] as string[], lit: [] as string[], faded: [] as string[] },
      relations: { plain: [] as string[], lit: [] as string[], faded: [] as string[] } }
    const n = (value: number) => value.toFixed(1)
    const emphasis = (a: string, b: string): keyof WebLinePaths =>
      lit.size > 0 && lit.has(a) && lit.has(b) ? 'lit' : lit.size > 0 || fadedByMatch(a) || fadedByMatch(b) ? 'faded' : 'plain'
    const heads: { from: WebDot; to: WebDot; kind: keyof WebLinePaths }[] = []
    for (const link of graph.value.prerequisites) {
      // Drawn from the prerequisite to the skill that builds on it.
      const from = byId.get(link.prerequisite), to = byId.get(link.skill)
      if (!from || !to || (from.x === to.x && from.y === to.y)) continue
      const kind = emphasis(link.prerequisite, link.skill)
      out.prerequisites[kind].push(`M ${n(from.x)} ${n(from.y)} L ${n(to.x)} ${n(to.y)}`)
      heads.push({ from, to, kind })
    }
    if (field('related')) {
      for (const [a, b] of graph.value.relations) {
        const from = byId.get(a), to = byId.get(b)
        if (from && to) out.relations[emphasis(a, b)].push(`M ${n(from.x)} ${n(from.y)} L ${n(to.x)} ${n(to.y)}`)
      }
    }
    const join = (paths: { plain: string[]; lit: string[]; faded: string[] }): WebLinePaths =>
      ({ plain: paths.plain.join(' '), lit: paths.lit.join(' '), faded: paths.faded.join(' ') })
    return { prerequisites: join(out.prerequisites), relations: join(out.relations), heads }
  })
  const headPaths = computed<WebLinePaths>(() => {
    const { zoom } = camera.value, arrows = field('arrows')
    const out = { plain: [] as string[], lit: [] as string[], faded: [] as string[] }
    const n = (value: number) => value.toFixed(2)
    const back = WEB_ARROW_PIXELS / zoom, wing = WEB_ARROW_PIXELS / 2 / zoom
    for (const { from, to, kind } of linePaths.value.heads) {
      if (kind !== 'lit' && !arrows) continue
      const dx = to.x - from.x, dy = to.y - from.y, length = Math.hypot(dx, dy)
      const edge = dotPixels(to.radius) / 2 / zoom
      if (length <= edge + dotPixels(from.radius) / 2 / zoom) continue
      const ux = dx / length, uy = dy / length, tipX = to.x - ux * edge, tipY = to.y - uy * edge
      const bx = tipX - ux * back, by = tipY - uy * back
      out[kind].push(`M ${n(tipX)} ${n(tipY)} L ${n(bx - uy * wing)} ${n(by + ux * wing)} L ${n(bx + uy * wing)} ${n(by - ux * wing)} Z`)
    }
    return { plain: out.plain.join(' '), lit: out.lit.join(' '), faded: out.faded.join(' ') }
  })
  const lines = computed<WebLines>(() => ({ prerequisites: linePaths.value.prerequisites, relations: linePaths.value.relations, heads: headPaths.value }))

  // Dragging. With full motion a live run of the layout's forces lets the
  // neighbours follow and stops within the emphasis duration of release;
  // with reduced or off motion only the held dot moves. At rest nothing runs.
  let held: { id: string; point: WebPoint } | null = null
  let frame: number | null = null
  let stopTimer: ReturnType<typeof setTimeout> | undefined
  const nextFrame = (run: () => void): number => typeof requestAnimationFrame === 'function' ? requestAnimationFrame(run) : Number(setTimeout(run, 16))
  const cancelFrame = (handle: number): void => { if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle); else clearTimeout(handle) }
  function liveFrame(): void {
    frame = null
    if (!held) return
    const base = new Map(positions.value)
    base.set(held.id, held.point)
    const next = continueWebLayout(graph.value, base, { pinned: new Set([held.id]) })
    working.value = next
    events.drag(next)
    frame = nextFrame(liveFrame)
  }
  function moveHeld(id: string, point: WebPoint): void {
    held = { id, point }
    if (motionReduced.value) {
      const next = new Map(positions.value)
      next.set(id, point)
      working.value = next
      events.drag(next)
      return
    }
    if (stopTimer !== undefined) { clearTimeout(stopTimer); stopTimer = undefined }
    if (frame === null) frame = nextFrame(liveFrame)
  }
  function stopDrag(): void {
    if (frame !== null) cancelFrame(frame)
    if (stopTimer !== undefined) clearTimeout(stopTimer)
    frame = null
    stopTimer = undefined
    held = null
    working.value = null
  }
  function releaseHeld(): void {
    if (!held) return
    if (motionReduced.value || frame === null) stopDrag()
    else stopTimer = setTimeout(stopDrag, motionDuration('emphasis'))
  }
  onBeforeUnmount(stopDrag)

  // Pointer gestures: press a dot to drag it, the background to pan.
  // Two touches pinch: they zoom about their midpoint and pan with it.
  type Gesture =
    | { kind: 'press'; pointerId: number; id: string | null; start: WebPoint }
    | { kind: 'dot'; pointerId: number; id: string; offset: WebPoint }
    | { kind: 'pan'; pointerId: number; start: WebPoint; camera: AtlasCamera }
    | { kind: 'pinch'; pointerId: number; distance: number; anchor: WebPoint; camera: AtlasCamera }
  let gesture: Gesture | null = null
  const pointers = new Map<number, WebPoint>()
  function pinchSpan(): { distance: number; middle: WebPoint } | null {
    const [a, b] = [...pointers.values()]
    if (!a || !b) return null
    return { distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  }
  /** The camera that shows `world` at the screen point `screen` at this zoom. */
  function cameraHolding(world: WebPoint, screen: WebPoint, zoom: number): AtlasCamera {
    return { x: world.x - (screen.x - size.value.width / 2) / zoom, y: world.y - (screen.y - size.value.height / 2) / zoom, zoom }
  }
  /** Zooms by a factor, keeping the layout point under a screen point (the centre by default) where it is. */
  function zoomBy(factor: number, about: WebPoint = { x: size.value.width / 2, y: size.value.height / 2 }): void {
    const zoom = clampZoom(camera.value.zoom * factor)
    if (zoom === camera.value.zoom) return
    setCamera(cameraHolding(toWorld(about), about, zoom))
  }
  /** Pans by screen pixels, as the pan controls do. */
  function panBy(dx: number, dy: number): void {
    const at = camera.value
    setCamera({ ...at, x: at.x + dx / at.zoom, y: at.y + dy / at.zoom })
  }
  /** The wheel zooms about the pointer, as on a map, and so does a trackpad pinch (a wheel with Ctrl held). The page scrolls from anywhere outside the graph. */
  function wheel(event: WheelEvent): void {
    event.preventDefault()
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? size.value.height : 1)
    zoomBy(Math.exp(-pixels * WEB_WHEEL_RATE * (event.ctrlKey ? WEB_PINCH_RATE : 1)), local(event))
  }
  /** Fits what is shown: the owner's fit (a null camera, which keeps fitting as the graph resizes), or this graph's own camera. */
  function fit(): void {
    if (events.fit) events.fit()
    else setCamera(fitCamera.value)
  }
  /**
   * Pans, when needed, so a dot sits inside the graph's edge by a margin:
   * keyboard focus never leaves the screen. `cover` is how many pixels of
   * the end edge or of the bottom a panel covers (the explorer's inspector,
   * floating beside the graph or as a sheet under it).
   */
  function reveal(id: string, cover: { end: number; bottom: number } = { end: 0, bottom: 0 }): void {
    const point = positions.value.get(id)
    if (!point) return
    const { zoom } = camera.value, at = pan.value, { width, height } = size.value
    const x = point.x * zoom + at.x, y = point.y * zoom + at.y
    const marginX = Math.min(WEB_FOCUS_MARGIN, width / 4), marginY = Math.min(WEB_FOCUS_MARGIN, height / 4)
    const rtl = cover.end > 0 && root.value !== undefined && getComputedStyle(root.value).direction === 'rtl'
    const left = marginX + (rtl ? cover.end : 0), right = width - marginX - (rtl ? 0 : cover.end)
    const dx = left >= right ? 0 : x < left ? x - left : x > right ? x - right : 0
    const bottom = height - marginY - cover.bottom
    const dy = marginY >= bottom ? 0 : y < marginY ? y - marginY : y > bottom ? y - bottom : 0
    if (dx || dy) panBy(dx, dy)
  }
  let suppressClick = false
  /** The dot the last click chose, and when: a double click opens it even if choosing it moved the graph under the pointer. */
  let lastClicked: { id: string; time: number } | null = null
  // A touch screen sends no double click, so two quick taps are paired here:
  // on a dot they open it, on the background they zoom in. A mouse's own
  // double click is handled by `doubleClick`.
  let lastPointerType = 'mouse'
  let lastBackgroundTap: { point: WebPoint; time: number } | null = null
  function local(event: MouseEvent): WebPoint {
    const box = root.value?.getBoundingClientRect()
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) }
  }
  function toWorld(point: WebPoint): WebPoint {
    const at = camera.value
    return { x: (point.x - size.value.width / 2) / at.zoom + at.x, y: (point.y - size.value.height / 2) / at.zoom + at.y }
  }
  function pointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    lastPointerType = event.pointerType || 'mouse'
    pressStart()
    pointers.set(event.pointerId, local(event))
    const span = pinchSpan()
    if (pointers.size === 2 && span) {
      if (gesture?.kind === 'dot') releaseHeld()
      suppressClick = true
      gesture = { kind: 'pinch', pointerId: event.pointerId, distance: span.distance, anchor: toWorld(span.middle), camera: camera.value }
      return
    }
    if (pointers.size > 2) return
    suppressClick = false
    gesture = { kind: 'press', pointerId: event.pointerId, id: event.isTrusted ? dotAt(local(event)) : skillOf(event.target), start: local(event) }
  }
  function pointerMove(event: PointerEvent): void {
    // A real pointer hovers by position (see dotAt); synthetic events use the buttons' own enter and leave.
    if (event.isTrusted && !gesture && event.pointerType !== 'touch') hover(dotAt(local(event)))
    if (!pointers.has(event.pointerId)) return
    const at = local(event)
    pointers.set(event.pointerId, at)
    if (gesture?.kind === 'pinch') {
      const span = pinchSpan()
      if (span) setCamera(cameraHolding(gesture.anchor, span.middle, clampZoom(gesture.camera.zoom * span.distance / gesture.distance)))
      return
    }
    if (!gesture || gesture.pointerId !== event.pointerId) return
    if (gesture.kind === 'press') {
      if (Math.hypot(at.x - gesture.start.x, at.y - gesture.start.y) < WEB_DRAG_THRESHOLD) return
      suppressClick = true
      root.value?.setPointerCapture?.(event.pointerId)
      // Whatever the camera shows when a gesture starts, it holds still while dots move.
      if (!localCamera.value && !field('camera')) setCamera(camera.value)
      const point = gesture.id ? positions.value.get(gesture.id) : undefined
      if (gesture.id && point) {
        const grabbed = toWorld(gesture.start)
        gesture = { kind: 'dot', pointerId: gesture.pointerId, id: gesture.id, offset: { x: grabbed.x - point.x, y: grabbed.y - point.y } }
      } else gesture = { kind: 'pan', pointerId: gesture.pointerId, start: gesture.start, camera: camera.value }
    }
    if (gesture.kind === 'dot') {
      const world = toWorld(at)
      moveHeld(gesture.id, { x: world.x - gesture.offset.x, y: world.y - gesture.offset.y })
    } else if (gesture.kind === 'pan') {
      const from = gesture.camera
      setCamera({ ...from, x: from.x - (at.x - gesture.start.x) / from.zoom, y: from.y - (at.y - gesture.start.y) / from.zoom })
    }
  }
  function pointerUp(event: PointerEvent): void {
    pressEnd()
    pointers.delete(event.pointerId)
    if (gesture?.kind === 'pinch') { if (pointers.size < 2) gesture = null; return }
    if (!gesture || gesture.pointerId !== event.pointerId) return
    if (gesture.kind === 'dot') releaseHeld()
    gesture = null
    if (root.value?.hasPointerCapture?.(event.pointerId)) root.value.releasePointerCapture(event.pointerId)
  }
  /**
   * A click that ends a drag or a pan selects nothing. Keyboard clicks
   * (detail 0) always pass. A real click is resolved by position: if it
   * landed on a button not yet moved after a zoom, or on the background
   * over a drawn dot whose button has not arrived, the dot under the
   * pointer is chosen. A click on the background away from every dot clears
   * the selection, except in a narrowed graph, which is built around it.
   */
  function clickCapture(event: MouseEvent): void {
    if (event.detail === 0) return
    if (suppressClick) {
      suppressClick = false
      event.stopPropagation()
      event.preventDefault()
      return
    }
    const target = skillOf(event.target)
    // A synthetic click (tests, assistive tools) is taken as aimed: its target decides.
    const at = event.isTrusted ? dotAt(local(event)) : target
    const touch = lastPointerType === 'touch'
    if (at === null) {
      if (target !== null) { event.stopPropagation(); event.preventDefault() }
      const point = local(event), before = lastBackgroundTap
      lastBackgroundTap = { point, time: event.timeStamp }
      if (touch && before && event.timeStamp - before.time < WEB_DOUBLE_TAP_MS && Math.hypot(point.x - before.point.x, point.y - before.point.y) < WEB_DOUBLE_TAP_PIXELS) {
        lastBackgroundTap = null
        openBackground(point)
        return
      }
      if (field('selectedId') !== null && !field('narrowed')) events.select(null)
      return
    }
    const again = touch && lastClicked !== null && lastClicked.id === at && event.timeStamp - lastClicked.time < WEB_DOUBLE_TAP_MS
    lastClicked = { id: at, time: event.timeStamp }
    if (again) {
      lastClicked = null
      event.stopPropagation()
      event.preventDefault()
      openDot(at)
      return
    }
    // On the right button: as usual.
    if (target === at) return
    event.stopPropagation()
    event.preventDefault()
    events.select(at)
  }
  /** A double click opens the skill under it, as it opens a file; on the background it zooms in about the pointer, as on a map, unless the owner opens something of its own. */
  function doubleClick(event: MouseEvent): void {
    // Two taps on a touch screen were already paired in `clickCapture`.
    if (event.isTrusted && lastPointerType === 'touch') return
    const recent = lastClicked && event.timeStamp - lastClicked.time < 600 ? lastClicked.id : null
    const id = (event.isTrusted ? dotAt(local(event)) : skillOf(event.target)) ?? recent
    if (id) openDot(id)
    else openBackground(local(event))
  }
  function openDot(id: string): void {
    if (events.open) events.open(id)
    else events.select(id)
  }
  function openBackground(point: WebPoint): void {
    if (events.openBackground) events.openBackground()
    else zoomBy(WEB_DOUBLE_CLICK_ZOOM, point)
  }
  /** The shown dot under a point of the root, within its pointer target, nearest first. */
  function dotAt(point: WebPoint): string | null {
    const { zoom } = camera.value, at = pan.value
    let best: string | null = null, bestDistance = Infinity
    for (const dot of dots.value) {
      const distance = Math.hypot(dot.x * zoom + at.x - point.x, dot.y * zoom + at.y - point.y)
      if (distance <= dotPixels(dot.radius) / 2 + WEB_HIT_PADDING && distance < bestDistance) { best = dot.id; bestDistance = distance }
    }
    return best
  }
  function pointerLeave(event: PointerEvent): void {
    if (event.isTrusted && !gesture) hover(null)
  }
  /** A button's own enter and leave serve synthetic events (tests, assistive tools); real pointers hover by position. */
  function dotEnter(event: PointerEvent, id: string): void { if (!event.isTrusted) hover(id) }
  function dotLeave(event: PointerEvent): void { if (!event.isTrusted) hover(null) }

  function dotClick(id: string): void { events.select(id) }

  function skillOf(target: EventTarget | null): string | null {
    const element = target instanceof Element ? target.closest<HTMLElement>('[data-skill]') : null
    return element && root.value?.contains(element) ? element.dataset.skill ?? null : null
  }
  /** The control of a dot: the element that carries `data-skill`, or the button inside it (the explorer's node wrapper). */
  function dotElement(id: string): HTMLElement | undefined {
    const element = [...root.value?.querySelectorAll<HTMLElement>('[data-skill]') ?? []].find(item => item.dataset.skill === id)
    return element instanceof HTMLButtonElement ? element : element?.querySelector<HTMLElement>('button') ?? element
  }
  /** Puts focus on the roving dot, such as when an owner moves focus into the graph. */
  function focus(): void {
    if (rovingId.value) focusDot(rovingId.value)
  }
  /** Puts keyboard focus on a dot and brings it on screen. The graph pans itself, so the page does not scroll to find the button. */
  function focusDot(id: string): void {
    activeId.value = id
    reveal(id)
    dotElement(id)?.focus({ preventScroll: true })
  }
  function focusIn(event: FocusEvent): void {
    const id = skillOf(event.target)
    if (!id) return
    focusedId.value = id
    activeId.value = id
    keyboardFocus.value = !pressing
    // Tab can land on a dot the camera has left behind.
    if (!pressing) reveal(id)
  }
  function focusOut(event: FocusEvent): void {
    if (event.relatedTarget instanceof Node && root.value?.contains(event.relatedTarget)) return
    focusedId.value = null
    keyboardFocus.value = false
  }
  const ARROWS: Record<string, WebDirection> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }
  const PANS: Record<WebDirection, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }
  /**
   * The graph's keys. Arrows move between dots, and with Shift they pan;
   * plus and minus zoom and 0 fits; Enter or Space selects a dot, and Enter
   * on the selected dot opens it; Escape clears the selection. Keys held
   * with Ctrl, Alt or the Command key are left to the browser and the app.
   */
  function keyDown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const direction = ARROWS[event.key]
    if (direction) {
      // The arrow keys never scroll the page.
      event.preventDefault()
      if (event.shiftKey) { panBy(PANS[direction][0] * WEB_KEY_PAN_PIXELS, PANS[direction][1] * WEB_KEY_PAN_PIXELS); return }
      keyboardFocus.value = true
      const from = rovingId.value
      const next = from ? webNearestInDirection(from, direction, positions.value, shownSet.value) : null
      if (next) focusDot(next)
      else if (from) reveal(from)
      return
    }
    if (event.key === '+' || event.key === '=') { event.preventDefault(); zoomBy(WEB_ZOOM_STEP); return }
    if (event.key === '-' || event.key === '_') { event.preventDefault(); zoomBy(1 / WEB_ZOOM_STEP); return }
    if (event.key === '0') { event.preventDefault(); fit(); return }
    const id = skillOf(event.target)
    if ((event.key === 'Enter' || event.key === ' ') && id) {
      // Handled here, so the button's own activation does not select twice.
      event.preventDefault()
      keyboardFocus.value = true
      if (event.key === 'Enter' && id === field('selectedId') && events.open) events.open(id)
      else events.select(id)
    } else if (event.key === 'Escape' && field('selectedId') !== null) {
      event.stopPropagation()
      events.select(null)
    }
  }
  function keyUp(event: KeyboardEvent): void {
    if (event.key === ' ' && skillOf(event.target)) event.preventDefault()
  }
  function pressStart(): void { pressing = true }
  function pressEnd(): void { pressing = false }
  function hover(id: string | null): void { hoverId.value = id }

  return {
    size, camera, pan, dots, dotLayers, selectedDot, names, lines, graph, motionReduced, rovingId, namedIds, litIds, dotPixels, hoverId, placeAll, flushPlacement,
    zoomBy, panBy, fit, reveal, wheel, dotClick, pointerDown, pointerMove, pointerUp, pointerLeave, clickCapture, doubleClick, focus, focusDot, focusIn, focusOut, keyDown, keyUp, hover, dotEnter, dotLeave, dotAt,
  }
}
