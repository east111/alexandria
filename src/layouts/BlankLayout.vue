<script setup lang="ts">
import WindowDragStrip from '@/components/layout/WindowDragStrip.vue'
</script>

<template>
  <div class="h-full overflow-y-auto bg-background safe-area-top safe-area-bottom safe-area-lr">
    <WindowDragStrip in-scroller />
    <slot />
  </div>
</template>
