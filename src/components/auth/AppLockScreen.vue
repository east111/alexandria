<script setup lang="ts">
import WindowDragStrip from '@/components/layout/WindowDragStrip.vue'

/** What App.vue shows while a profile locks, and after cleanup failed. */
defineProps<{ state: 'locking' | 'failed' }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <div class="flex items-center justify-center h-full bg-background safe-area-top" role="status" aria-live="polite">
    <WindowDragStrip />
    <div class="text-center max-w-sm p-6">
      <template v-if="state === 'failed'">
        <p class="text-sm text-muted-foreground">{{ $t('common.app.lockFailed') }}</p>
        <button type="button" class="mt-4 rounded-lg bg-primary px-4 py-2 text-primary-foreground" @click="$emit('retry')">
          {{ $t('common.actions.retry') }}
        </button>
      </template>
      <template v-else>
        <div data-progress aria-hidden="true" class="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p class="text-sm text-muted-foreground">{{ $t('common.app.locking') }}</p>
      </template>
    </div>
  </div>
</template>
