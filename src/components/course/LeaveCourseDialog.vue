<script setup lang="ts">
// Asks a learner who finished a course whether to leave it and remove the
// plugins it downloaded. Presentational: the parent leaves the course
// (`leave_course`) and passes `leaving` / `error`.
import { AppModal, AppButton } from '@/components/ui'

defineProps<{
  open: boolean
  courseTitle: string
  /** Display names of the plugins the course uses. */
  pluginNames: string[]
  leaving: boolean
  error: string | null
}>()

const emit = defineEmits<{ leave: []; keep: [] }>()
</script>

<template>
  <AppModal :open="open" :title="$t('courses.leave.title', { course: courseTitle })" max-width="28rem" @close="!leaving && emit('keep')">
    <p class="text-sm text-muted-foreground">{{ $t('courses.leave.body') }}</p>

    <div v-if="pluginNames.length" class="mt-4 rounded-lg border border-border bg-muted/40 p-3">
      <p class="text-xs font-medium text-muted-foreground">{{ $t('courses.leave.pluginsHeading') }}</p>
      <ul class="mt-2 space-y-1" data-testid="leave-course-plugins">
        <li v-for="name in pluginNames" :key="name" class="flex items-center gap-2 text-sm leading-5 text-foreground">
          <svg class="h-4 w-4 shrink-0 text-muted-foreground" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" aria-hidden="true">
            <path stroke-linecap="round" stroke-linejoin="round" d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z" />
          </svg>
          <span class="truncate">{{ name }}</span>
        </li>
      </ul>
      <p class="mt-2 text-xs text-muted-foreground">{{ $t('courses.leave.sharedNote') }}</p>
    </div>

    <p v-if="error" role="alert" class="mt-3 text-sm text-error">{{ $t('courses.leave.failed', { error }) }}</p>

    <template #footer>
      <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <AppButton variant="ghost" :disabled="leaving" data-testid="leave-course-keep" @click="emit('keep')">
          {{ $t('courses.leave.keep') }}
        </AppButton>
        <AppButton variant="primary" :loading="leaving" data-testid="leave-course-confirm" @click="emit('leave')">
          {{ $t('courses.leave.leave') }}
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>
