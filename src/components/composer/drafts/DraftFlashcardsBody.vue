<script setup lang="ts">
// The body of a flashcards draft in the review panel: read-only while the
// author reviews it, editable front/back fields after Edit.
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { AppButton, AppInput } from '@/components/ui'
import type { DraftFlashcards } from '@/types'

const props = defineProps<{ value: DraftFlashcards; editing: boolean }>()
const emit = defineEmits<{ 'update:value': [value: DraftFlashcards] }>()
const { t } = useI18n()
const MAX_CARDS = 20
const root = ref<HTMLElement | null>(null)

function update(change: (next: DraftFlashcards) => void) {
  const next: DraftFlashcards = {
    cards: props.value.cards.map(card => ({ ...card })),
  }
  change(next)
  emit('update:value', next)
}

watch(() => props.editing, async (editing) => {
  if (!editing) return
  await nextTick()
  root.value?.querySelector<HTMLInputElement>('input')?.focus()
})
</script>

<template>
  <div ref="root" class="space-y-3" data-draft-body="flashcards">
    <template v-if="!editing">
      <dl class="divide-y divide-border text-sm">
        <div
          v-for="(card, index) in value.cards"
          :key="index"
          class="grid gap-1 py-2.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] sm:gap-4"
          data-draft-card
        >
          <dt class="font-medium break-words">{{ card.front }}</dt>
          <dd class="text-muted-foreground break-words">{{ card.back }}</dd>
        </div>
      </dl>
    </template>
    <template v-else>
      <fieldset class="space-y-3">
        <legend class="label text-xs text-muted-foreground">{{ t('instructor.studio.drafts.flashcards') }}</legend>
        <div
          v-for="(card, index) in value.cards"
          :key="index"
          class="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_auto] sm:items-end"
          data-draft-card-edit
        >
          <AppInput
            :model-value="card.front"
            :label="t('instructor.studio.drafts.cardFront')"
            :maxlength="200"
            @update:model-value="text => update(next => { next.cards[index]!.front = text })"
          />
          <AppInput
            :model-value="card.back"
            :label="t('instructor.studio.drafts.cardBack')"
            :maxlength="600"
            @update:model-value="text => update(next => { next.cards[index]!.back = text })"
          />
          <AppButton
            type="button"
            variant="ghost"
            size="sm"
            :disabled="value.cards.length <= 1"
            :aria-label="t('instructor.studio.drafts.removeCard', { front: card.front })"
            @click="update(next => { next.cards.splice(index, 1) })"
          >
            {{ t('common.actions.remove') }}
          </AppButton>
        </div>
        <AppButton
          type="button"
          variant="secondary"
          size="sm"
          :disabled="value.cards.length >= MAX_CARDS"
          @click="update(next => { next.cards.push({ front: '', back: '' }) })"
        >
          {{ t('instructor.studio.drafts.addCard') }}
        </AppButton>
      </fieldset>
    </template>
  </div>
</template>
