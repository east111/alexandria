<script setup lang="ts">
// The body of a three-step hint ladder draft in the review panel: read-only
// while the author reviews it, three editable step fields after Edit.
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { AppInput } from '@/components/ui'
import type { DraftHintLadder } from '@/types'

const props = defineProps<{ value: DraftHintLadder; editing: boolean }>()
const emit = defineEmits<{ 'update:value': [value: DraftHintLadder] }>()
const { t } = useI18n()
const root = ref<HTMLElement | null>(null)

function update(index: number, text: string) {
  const hints = [...props.value.hints]
  hints[index] = text
  emit('update:value', { hints })
}

watch(() => props.editing, async (editing) => {
  if (!editing) return
  await nextTick()
  root.value?.querySelector<HTMLInputElement>('input')?.focus()
})
</script>

<template>
  <div ref="root" class="space-y-3" data-draft-body="hint_ladder">
    <template v-if="!editing">
      <ol class="space-y-2">
        <li
          v-for="(hint, index) in value.hints"
          :key="index"
          class="rounded-lg border border-border p-3 text-sm"
          data-draft-hint
        >
          <span class="block text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {{ t('instructor.studio.drafts.hintStep', { step: index + 1 }) }}
          </span>
          <p class="mt-1 break-words leading-relaxed">{{ hint }}</p>
        </li>
      </ol>
    </template>
    <template v-else>
      <div class="space-y-3">
        <div
          v-for="(hint, index) in value.hints"
          :key="index"
          data-draft-hint-edit
        >
          <AppInput
            :model-value="hint"
            :label="t('instructor.studio.drafts.hintStep', { step: index + 1 })"
            :maxlength="500"
            @update:model-value="text => update(index, text)"
          />
        </div>
      </div>
    </template>
  </div>
</template>
