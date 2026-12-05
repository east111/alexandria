<script setup lang="ts">
/**
 * The window's drag strip on a screen with no top bar: a clear 48-pixel band
 * across the top of the window that takes no layout space. Mount it as the
 * first child of the screen's root. Controls in the screen sit above it (the
 * `.window-drag-strip ~ *` rule in main.css), so it never takes their presses;
 * everything else under it moves the window. Renders nothing on iOS and
 * Android. The main app's top bar binds `windowDragRegion` itself instead.
 *
 * When the screen's root is a scroll container, set `inScroller`: the strip
 * then sticks to the top of the container's content box, beside its
 * scrollbar rather than over it, so pressing the scrollbar never moves the
 * window.
 */
import { hasWindowDragRegion, windowDragRegion } from '@/utils/windowDragRegion'

defineProps<{ inScroller?: boolean }>()
</script>

<template>
  <div
    v-if="hasWindowDragRegion"
    class="window-drag-strip"
    :class="{ 'window-drag-strip--in-scroller': inScroller }"
    v-bind="windowDragRegion"
    aria-hidden="true"
  />
</template>

<style scoped>
.window-drag-strip {
  position: fixed;
  top: 0;
  inset-inline: 0;
  height: 48px;
  z-index: 1;
}

/* A block child of the scroll container: as wide as its content box, and the
   negative margin keeps it out of the layout. */
.window-drag-strip--in-scroller {
  position: sticky;
  inset-inline: auto;
  margin-bottom: -48px;
}
</style>
