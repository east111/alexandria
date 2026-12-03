<script setup lang="ts">
import AppModal from './AppModal.vue'
import AppButton from './AppButton.vue'

interface Props {
  open: boolean
  title: string
  message?: string
  confirmLabel?: string
  confirmVariant?: 'primary' | 'danger' | 'governance'
  loading?: boolean
}

withDefaults(defineProps<Props>(), {
  message: '',
  confirmLabel: '',
  confirmVariant: 'primary',
  loading: false,
})

defineEmits<{ confirm: []; cancel: [] }>()
</script>

<template>
  <AppModal :open="open" :title="title" max-width="28rem" phone-sheet @close="$emit('cancel')">
    <p v-if="message" class="text-sm text-muted-foreground mb-4">
      {{ message }}
    </p>
    <slot />
    <template #footer>
      <div class="confirm-actions flex justify-end gap-2">
        <AppButton variant="ghost" :disabled="loading" @click="$emit('cancel')">
          {{ $t('common.actions.cancel') }}
        </AppButton>
        <AppButton :variant="confirmVariant" :loading="loading" @click="$emit('confirm')">
          {{ confirmLabel || $t('common.actions.confirm') }}
        </AppButton>
      </div>
    </template>
  </AppModal>
</template>

<style scoped>
/* On a phone (AppModal's sheet query) the actions stack full width, the
   confirming one on top. */
@media (max-width: 700px), (pointer: coarse) and (max-height: 500px) and (max-width: 950px) {
  .confirm-actions { flex-direction: column-reverse; }
  .confirm-actions > * { width: 100%; min-height: 44px; }
}
</style>
