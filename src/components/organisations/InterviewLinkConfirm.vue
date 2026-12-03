<script setup lang="ts">
import { onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { ConfirmDialog } from '@/components/ui'
import { useInterviewLinkConfirm } from '@/deeplink/confirmInterviewLink'

// Asks before an interview link from outside the app contacts the server it
// names. Mounted while a profile is unlocked; locking the profile cancels an
// open question.
const { t } = useI18n()
const { host, answer } = useInterviewLinkConfirm()

onUnmounted(() => answer(false))
</script>

<template>
  <ConfirmDialog
    :open="host !== null"
    :title="t('organisations.panelLink.title')"
    :confirm-label="t('organisations.panelLink.open')"
    @confirm="answer(true)"
    @cancel="answer(false)"
  >
    <i18n-t keypath="organisations.panelLink.body" tag="p" class="text-sm text-foreground leading-relaxed" data-testid="panel-link-confirm">
      <template #host><span class="font-mono text-xs bg-muted rounded px-1.5 py-0.5 break-all">{{ host }}</span></template>
    </i18n-t>
  </ConfirmDialog>
</template>
