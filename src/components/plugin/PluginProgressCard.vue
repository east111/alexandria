<script setup lang="ts">
/**
 * The one progress card for plugin work that makes a learner wait: the host
 * downloading a plugin's files (`PluginDownloadState`) and a plugin setting
 * itself up (`alex.progress`, shown over the activity by `PluginHost`).
 *
 * The bar is determinate with `fraction` (0–1), split into `steps` with
 * `step` (0-based) running, or a sweep when neither is known.
 */
import { computed } from 'vue'

const props = defineProps<{
  title: string
  detail?: string | null
  fraction?: number | null
  step?: number | null
  steps?: number | null
}>()

const segments = computed(() =>
  props.steps && props.steps > 1 && props.fraction == null ? Math.min(props.steps, 12) : 0,
)
const current = computed(() => Math.max(0, Math.min(props.step ?? 0, segments.value - 1)))
const pct = computed(() =>
  props.fraction == null ? null : Math.round(Math.min(1, Math.max(0, props.fraction)) * 100),
)
</script>

<template>
  <div
    class="w-full max-w-sm rounded-xl border border-border bg-card px-5 py-4 text-start shadow-lg"
    role="status"
    data-testid="plugin-progress"
  >
    <p class="text-sm font-semibold text-foreground">{{ title }}</p>

    <div
      class="mt-3 flex gap-1"
      role="progressbar"
      :aria-label="title"
      :aria-valuenow="pct ?? (segments ? current + 1 : undefined)"
      aria-valuemin="0"
      :aria-valuemax="pct != null ? 100 : segments || undefined"
    >
      <template v-if="segments">
        <span
          v-for="i in segments"
          :key="i"
          class="pp-seg h-2 flex-1 overflow-hidden rounded-full"
          :data-state="i - 1 < current ? 'done' : i - 1 === current ? 'active' : 'pending'"
        ><i v-if="i - 1 === current" class="pp-sweep" data-progress /></span>
      </template>
      <span v-else class="pp-seg h-2 flex-1 overflow-hidden rounded-full" data-state="pending">
        <span
          v-if="pct != null"
          class="block h-full rounded-full bg-primary transition-all duration-(--duration-slow)"
          :style="{ width: `${pct}%` }"
        />
        <i v-else class="pp-sweep" data-progress />
      </span>
    </div>

    <p v-if="detail" class="mt-2 text-xs text-muted-foreground">{{ detail }}</p>
  </div>
</template>

<style scoped>
.pp-seg[data-state='pending'] {
  background: var(--app-border);
}
.pp-seg[data-state='done'] {
  background: var(--app-primary);
}
.pp-seg[data-state='active'] {
  position: relative;
  background: color-mix(in srgb, var(--app-primary) 30%, var(--app-border));
}
.pp-seg {
  position: relative;
}
/* No byte count to show: a band of the primary colour sweeps across. */
.pp-sweep {
  position: absolute;
  inset: 0;
  width: 45%;
  border-radius: inherit;
  background: var(--app-primary);
  animation: pp-sweep 1.3s ease-in-out infinite;
}
@keyframes pp-sweep {
  from {
    transform: translateX(-100%);
  }
  to {
    transform: translateX(225%);
  }
}
</style>
