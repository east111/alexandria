// The remembered skill graph view, one profile preference per surface: the
// skills page remembers its view in the `ui.skill_graph_view` synced setting,
// and the graph expanded from the sidebar in `ui.skill_graph_expanded_view`.
// Both open in Simple until the learner chooses. The backend holds both to
// `simple` or `detailed`.
//
// Simple is the web graph: every skill a dot, drawn by `useWebGraph`.
// Detailed is the card map.

import { computed, type WritableComputedRef } from 'vue'

import type { AtlasSurface } from './useSkillAtlas'
import { useSetting } from './useSettings'

export const SKILL_GRAPH_VIEWS = ['simple', 'detailed'] as const
export type SkillGraphView = typeof SKILL_GRAPH_VIEWS[number]
/** The view every surface shows until the learner chooses. */
export const DEFAULT_SKILL_GRAPH_VIEW: SkillGraphView = 'simple'

export function isSkillGraphView(value: unknown): value is SkillGraphView {
  return SKILL_GRAPH_VIEWS.some(view => view === value)
}

/** Each surface's settings key. */
export const SKILL_GRAPH_VIEW_SETTINGS = {
  page: 'ui.skill_graph_view',
  modal: 'ui.skill_graph_expanded_view',
} as const satisfies Record<AtlasSurface, string>

/**
 * Two-way ref onto a surface's remembered view. Reads Simple whenever its
 * setting is missing or holds anything other than a known view.
 */
export function useSkillGraphView(surface: AtlasSurface): WritableComputedRef<SkillGraphView> {
  const setting = useSetting<unknown>(SKILL_GRAPH_VIEW_SETTINGS[surface])
  return computed<SkillGraphView>({
    get: () => (isSkillGraphView(setting.ref.value) ? setting.ref.value : DEFAULT_SKILL_GRAPH_VIEW),
    set: (view) => {
      void setting.set(view)
    },
  })
}
