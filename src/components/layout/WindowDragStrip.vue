<script setup lang="ts">
/**
 * The window's drag strip on a screen with no top bar: a clear 48-pixel band
 * across the top of the window that takes no layout space. Mount it as the
 * first child of the screen's root. Controls in the screen sit above it (the
 * `.window-drag-strip ~ *` rule in main.css), so it never takes their presses;
 * everything else under it moves the window. Renders nothing on iOS and
 * Android. The main app's top bar binds `windowDragRegion` itself instead.
 */
import { hasWindowDragRegion, windowDragRegion } from '@/utils/windowDragRegion'
</script>

<template>
  <div v-if="hasWindowDragRegion" class="window-drag-strip" v-bind="windowDragRegion" aria-hidden="true" />
</template>

<style scoped>
.window-drag-strip {
  position: fixed;
  top: 0;
  inset-inline: 0;
  height: 48px;
  z-index: 1;
}
</style>
