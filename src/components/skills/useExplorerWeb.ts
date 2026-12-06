import { computed, onBeforeUnmount, shallowRef, watch, type Ref } from 'vue'
import type { SkillGraphView } from '@/composables/useSkillGraphView'
import type { AtlasField, AtlasModel, AtlasNode } from '@/utils/skillAtlas'
import type { AtlasCamera, AtlasViewState } from '@/utils/skillAtlasView'
import { webLayoutEntry, webNarrowedIds, type WebPoint } from '@/utils/webGeometry'
import type { NodeBox } from './atlasLayout'
import { useWebGraph, type WebDot } from './useWebGraph'

/** What the explorer's Simple view (the web graph) reads from the explorer, through getters so it sees changes. */
export interface ExplorerWebInput {
  model: AtlasModel
  view: AtlasViewState
  viewMode: SkillGraphView
  reducedMotion: boolean
  /** The owner's shared dragged positions; without them the explorer keeps its own. */
  webPositions: ReadonlyMap<string, WebPoint> | null
  /** The inspector's prerequisite or dependent focus; empty when off. */
  neighborhoodIds: ReadonlySet<string>
  /** Skills matching the search (every skill without a query), and whether there is a query. */
  matchIds: ReadonlySet<string>
  searching: boolean
  /** The search has few enough matches to name each one on the graph. */
  nameMatches: boolean
}

export interface ExplorerWebOptions {
  input: () => ExplorerWebInput
  /** The explorer's view update; the adapter publishes the Web camera and its own changes through it. */
  update: (patch: Partial<AtlasViewState>) => void
  dragged: (positions: ReadonlyMap<string, WebPoint>) => void
  reset: () => void
  /** Opens a skill: a double click on its dot, or Enter on the selected dot. */
  open: (skillId: string) => void
  /** Runs a task when the main thread is idle; the explorer cancels what is left when it goes. */
  whenIdle: (run: () => void) => void
  map: Readonly<Ref<HTMLElement | undefined>>
  /** The layers the pan moves: the explorer's canvas and its names layer. */
  layers: () => readonly (Element | null | undefined)[]
}

/**
 * The explorer's Simple view: the shared web graph geometry and interaction
 * placed on the explorer's own node elements, the display tools' actions, and
 * the camera that the graph moves live and the view hears of when a gesture
 * ends. Every handler is a no-op in Detailed and says whether it handled the
 * event, so the explorer delegates to it once per handler. Everything the web
 * graph reads is empty in Detailed, so that view never pays for it.
 */
export function useExplorerWeb({ input: source, update, dragged, reset: resetOwner, open, whenIdle, map, layers }: ExplorerWebOptions) {
  // Read once per change of the explorer's state, never once per dot or per frame.
  const current = computed(source)
  const input = (): ExplorerWebInput => current.value
  const active = computed(() => input().viewMode === 'simple')
  const entry = computed(() => webLayoutEntry(input().model))
  const view = computed(() => input().view)
  const selectedId = computed(() => view.value.selectedSkillId)

  /** The explorer's own drags, used when the owner passes no positions. */
  const ownDragged = shallowRef<{ model: AtlasModel; positions: ReadonlyMap<string, WebPoint> } | null>(null)
  const positions = computed(() => input().webPositions ??
    (ownDragged.value?.model === input().model ? ownDragged.value.positions : entry.value.layout))
  /** Narrowed to the selection: only skills within the chosen steps show. */
  const narrowed = computed(() => active.value && view.value.webNarrowed && selectedId.value !== null && input().model.nodeById.has(selectedId.value))
  const shownIds = computed(() => narrowed.value
    ? webNarrowedIds(entry.value.graph, selectedId.value!, view.value.neighborhoodDepth, view.value.webRelated) : null)
  const fieldFocused = computed(() => view.value.focusedFieldId !== null || view.value.unassignedFocused)
  /** Skills in the focused field. */
  const fieldIds = computed(() => fieldFocused.value
    ? new Set(input().model.nodes.filter(node => node.fieldId === view.value.focusedFieldId).map(node => node.skill.id)) : null)
  /** Search and field focus fade every skill outside them. */
  const matchIds = computed(() => {
    if (!active.value || (!input().searching && !fieldFocused.value)) return null
    return new Set([...input().matchIds].filter(skillId => !fieldIds.value || fieldIds.value.has(skillId)))
  })

  const EMPTY_POSITIONS: ReadonlyMap<string, WebPoint> = new Map()
  const graph = useWebGraph(() => ({
    model: input().model,
    graph: entry.value.graph,
    positions: active.value ? positions.value : EMPTY_POSITIONS,
    selectedId: active.value ? selectedId.value : null,
    // The inspector's focus lights its own neighbourhood in place of the selection's.
    focusIds: active.value && input().neighborhoodIds.size > 0 ? input().neighborhoodIds : null,
    matchIds: matchIds.value,
    shownIds: shownIds.value,
    fitIds: active.value ? fieldIds.value : null,
    narrowed: narrowed.value,
    names: view.value.webNames, spareNames: active.value, nameIds: active.value && input().nameMatches ? matchIds.value : null,
    arrows: view.value.webArrows, related: view.value.webRelated,
    camera: view.value.webCamera, compact: false, reducedMotion: input().reducedMotion,
  }), {
    select: skillId => { if (skillId) select(skillId); else clearSelection() },
    camera: cameraMoved,
    open, fit,
    drag: next => {
      if (!input().webPositions) ownDragged.value = { model: input().model, positions: next }
      dragged(next)
    },
  }, computed(() => active.value ? map.value : undefined), () => active.value ? layers() : [])

  const dotById = computed(() => new Map(graph.dots.value.map(dot => [dot.id, dot])))
  function dot(node: AtlasNode): WebDot | undefined { return active.value ? dotById.value.get(node.skill.id) : undefined }
  /** The nodes drawn in Web, in model order; null outside Web. */
  const nodes = computed(() => active.value ? graph.dots.value.map(dot => dot.node) : null)
  /**
   * Node boxes for the canvas attributes; empty in Web, where `useWebGraph`
   * writes each node's box itself, so a pan or zoom renders no node. Null
   * outside Web.
   */
  const NO_BOXES: ReadonlyMap<string, NodeBox> = new Map()
  const nodeBoxes = computed(() => active.value ? NO_BOXES : null)
  /** Web draws in screen pixels: one canvas unit per pixel of the map. Null outside Web. */
  const canvasBox = computed(() => {
    if (!active.value) return null
    const { width, height } = graph.size.value
    return { viewBox: `0 0 ${width} ${height}`, width, height }
  })
  // The lines and names follow the camera. Read through getters
  // by layers of their own, so a camera move re-renders them, not the explorer.
  const lineLayer = { get items() { return active.value ? [graph.lines.value] : [] } }
  const nameLayer = { get items() { return active.value ? [graph.names.value] : [] } }
  const dotLayer = { get items() { return active.value ? [{ layers: graph.dotLayers.value, selected: graph.selectedDot.value }] : [] } }
  /** The Web camera on the map element, for checks that follow it, set directly so a pan renders nothing else. */
  watch(() => active.value ? graph.camera.value : null, at => {
    if (at && map.value) map.value.dataset.camera = `${at.x} ${at.y} ${at.zoom}`
  }, { flush: 'post' })

  // The graph draws a moved camera at once; the view hears of it when the
  // gesture ends (or when idle, for the wheel and the keys), so a pan
  // re-renders the graph and not the explorer and its owner on every frame.
  let pendingCamera: AtlasCamera | null = null
  /** Pointers pressed on the map. */
  const pointers = new Set<number>()
  let cameraScheduled = false
  function cameraMoved(at: AtlasCamera): void {
    pendingCamera = at
    if (pointers.size > 0 || cameraScheduled) return
    cameraScheduled = true
    whenIdle(() => { cameraScheduled = false; if (pointers.size === 0) publishCamera() })
  }
  function publishCamera(): void {
    const at = pendingCamera
    pendingCamera = null
    if (at) update({ webCamera: at })
  }
  watch(() => input().viewMode, publishCamera, { flush: 'sync' })
  // Leaving Web, the explorer measures the nodes to move them to the next
  // view: any buttons still waiting to be moved after a zoom are moved first.
  watch(() => input().viewMode, (mode, before) => { if (before === 'simple' && mode !== 'simple') graph.flushPlacement() }, { flush: 'sync' })
  onBeforeUnmount(publishCamera)
  /**
   * A view update with the camera a gesture has moved but not yet published.
   * A camera set on purpose (Fit, Reset, a field, narrowing) replaces it.
   */
  function withPendingCamera(patch: Partial<AtlasViewState>): Partial<AtlasViewState> {
    const pending = pendingCamera
    pendingCamera = null
    return pending && !('webCamera' in patch) ? { webCamera: pending, ...patch } : patch
  }

  // Actions.
  /** Selects a skill. Narrowed, the graph re-centres on it and fits; a choice made off the map is brought to the middle at the same zoom. */
  function select(skillId: string, fromElsewhere = false): boolean {
    if (!active.value) return false
    const at = positions.value.get(skillId)
    update({ selectedSkillId: skillId, inspectorCollapsed: false,
      ...(view.value.webNarrowed ? { webCamera: null } : fromElsewhere && at ? { webCamera: { x: at.x, y: at.y, zoom: graph.camera.value.zoom } } : {}) })
    return true
  }
  function clearSelection(): void {
    update({ selectedSkillId: null, webNarrowed: false, ...(view.value.webNarrowed ? { webCamera: null } : {}) })
  }
  /** Fades the other fields and fits the camera to this one. */
  function focusField(field: AtlasField): boolean {
    if (!active.value) return false
    update({ focusedFieldId: field.id, unassignedFocused: field.id === null, webCamera: null })
    return true
  }
  function allFields(): void { update({ focusedFieldId: null, unassignedFocused: false, webCamera: null }) }
  function narrow(around: boolean): void { update({ webNarrowed: around, webCamera: null }) }
  /** A changed depth re-fits a narrowed graph. */
  function depthPatch(): Partial<AtlasViewState> { return narrowed.value ? { webCamera: null } : {} }
  function fit(): void { update({ webCamera: null }) }
  /** After the explorer's Reset: every dragged dot goes back, on every surface. */
  function reset(): void {
    if (!active.value) return
    ownDragged.value = null
    resetOwner()
  }

  // Map handlers. Each returns whether Web handled the event.
  function pointerDown(event: PointerEvent): boolean {
    if (!active.value) return false
    if (event.pointerType !== 'mouse' || event.button === 0) pointers.add(event.pointerId)
    graph.pointerDown(event)
    return true
  }
  function pointerMove(event: PointerEvent): boolean {
    if (!active.value) return false
    graph.pointerMove(event)
    return true
  }
  function pointerEnd(event: PointerEvent): boolean {
    if (!active.value) return false
    graph.pointerUp(event)
    if (pointers.delete(event.pointerId) && pointers.size === 0) publishCamera()
    return true
  }
  function click(event: MouseEvent): boolean {
    if (!active.value) return false
    graph.clickCapture(event)
    return true
  }
  /** In Web the arrow keys rove between dots and never pan. */
  function keyDown(event: KeyboardEvent): boolean {
    if (!active.value) return false
    graph.keyDown(event)
    return true
  }
  function keyUp(event: KeyboardEvent): void { if (active.value) graph.keyUp(event) }
  function focusIn(event: FocusEvent): void { if (active.value) graph.focusIn(event) }
  function focusOut(event: FocusEvent): void { if (active.value) graph.focusOut(event) }
  function wheel(event: WheelEvent): boolean {
    if (!active.value) return false
    graph.wheel(event)
    return true
  }
  function doubleClick(event: MouseEvent): boolean {
    if (!active.value) return false
    graph.doubleClick(event)
    return true
  }
  /** Pans, when needed, so a dot is clear of a panel covering this many pixels of the graph's end edge or of its bottom. */
  function revealClear(skillId: string, cover: { end: number; bottom: number }): void {
    if (active.value && (cover.end > 0 || cover.bottom > 0)) graph.reveal(skillId, cover)
  }
  /** Gives a dot keyboard focus and brings it on screen. */
  function focusDot(skillId: string): boolean {
    if (!active.value) return false
    graph.focusDot(skillId)
    return true
  }
  function hover(skillId: string | null): void { if (active.value) graph.hover(skillId) }
  function dotEnter(event: PointerEvent, skillId: string): void { if (active.value) graph.dotEnter(event, skillId) }
  function dotLeave(event: PointerEvent): void { if (active.value) graph.dotLeave(event) }
  function pointerLeave(event: PointerEvent): void { if (active.value) graph.pointerLeave(event) }

  return {
    active, narrowed, nodes, nodeBoxes, canvasBox, dot, lineLayer, nameLayer, dotLayer, withPendingCamera,
    select, focusField, allFields, narrow, depthPatch, fit, reset, focusDot, revealClear,
    pointerDown, pointerMove, pointerEnd, pointerLeave, click, doubleClick, keyDown, keyUp, focusIn, focusOut, wheel, hover, dotEnter, dotLeave,
  }
}
