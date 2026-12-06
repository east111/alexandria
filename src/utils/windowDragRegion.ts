import { isMobilePlatform } from '@/composables/usePlatform'

/**
 * Where the desktop window drags from. This module is the only place that
 * decides it; see docs/window-drag-regions-spec.md.
 *
 * Bind `windowDragRegion` on the element that is the window's 48-pixel top
 * strip (`v-bind="windowDragRegion"`). It carries Tauri's drag region in its
 * `deep` form: a press anywhere in the element moves the window, except on a
 * link, button, field, label, focusable or interactive-role element, where
 * Tauri's own drag script stops. A surface inside the strip that must never
 * drag (a menu opened from it, say) is marked `data-tauri-drag-region="false"`.
 *
 * On iOS and Android the system moves windows: there it binds nothing and
 * `hasWindowDragRegion` is false.
 */
export const hasWindowDragRegion = !isMobilePlatform

export const windowDragRegion: Readonly<Record<string, string>> = hasWindowDragRegion
  ? { 'data-tauri-drag-region': 'deep' }
  : {}
