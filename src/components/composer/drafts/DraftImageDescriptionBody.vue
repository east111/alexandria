<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { AppTextarea } from '@/components/ui'

const props = defineProps<{ value: { description: string }; editing: boolean }>()
const emit = defineEmits<{ 'update:value': [value: { description: string }] }>()
const { t } = useI18n()
const root = ref<HTMLElement | null>(null)
watch(() => props.editing, async editing => {
  if (editing) {
    await nextTick()
    root.value?.querySelector('textarea')?.focus()
  }
})
</script>

<template>
  <div ref="root">
    <AppTextarea v-if="editing" :model-value="value.description" :label="t('instructor.studio.drafts.description')" :maxlength="1200" required @update:model-value="description => emit('update:value', { description })" />
    <p v-else class="break-words">{{ value.description }}</p>
  </div>
</template>
