<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { AppButton, AppSpinner } from '@/components/ui'
import { useLocalApi } from '@/composables/useLocalApi'
import type { SearchPackStatus } from '@/types'

type InstallOutcome = 'installed' | 'needs_consent' | 'unknown_cost' | 'cancelled'
const { invoke } = useLocalApi()
const { t, locale } = useI18n()
const pack = ref<SearchPackStatus>()
const consent = ref<'needs_consent' | 'unknown_cost' | null>(null)
const installing = ref(false)
const stopping = ref(false)
const failed = ref(false)
const downloading = computed(() => installing.value || pack.value?.state === 'downloading')
const size = computed(() => t('speech.packs.megabytes', {
  value: new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format((pack.value?.size_bytes ?? 0) / 1_000_000),
}))

let timer: ReturnType<typeof setTimeout> | undefined
let mounted = true

async function refresh() {
  clearTimeout(timer)
  try {
    pack.value = await invoke<SearchPackStatus>('search_pack_status')
    // A transfer can outlive the Settings view that started it.
    if (mounted && pack.value.state === 'downloading' && !installing.value) {
      timer = setTimeout(refresh, 1000)
    }
  } catch {
    failed.value = true
  }
}

async function install(allowMetered: boolean) {
  failed.value = false
  consent.value = null
  installing.value = true
  try {
    const outcome = await invoke<InstallOutcome>('search_pack_install', { allowMetered })
    consent.value = outcome === 'needs_consent' || outcome === 'unknown_cost' ? outcome : null
  } catch {
    failed.value = true
  } finally {
    installing.value = false
    await refresh()
  }
}

async function stop(cancel: boolean) {
  failed.value = false
  stopping.value = true
  try {
    if (cancel) await invoke('search_pack_cancel')
    else await invoke('search_pack_remove')
  } catch {
    failed.value = true
  } finally {
    await refresh()
    stopping.value = false
  }
}

onMounted(refresh)
onBeforeUnmount(() => { mounted = false; clearTimeout(timer) })
</script>

<template>
  <section class="space-y-2" :aria-label="t('settings.searchPack.title')">
    <h4 class="text-sm font-semibold text-foreground">{{ t('settings.searchPack.title') }}</h4>
    <div class="flex flex-wrap items-center gap-3 rounded-lg border border-border p-4">
      <template v-if="pack">
        <div class="min-w-0 grow basis-48 text-sm">
          <span>{{ size }}</span>
          <span v-if="downloading" role="status"> · {{ t('settings.searchPack.downloading') }}</span>
          <span v-else-if="pack.state === 'ready'"> · {{ t('speech.packs.installed') }}</span>
          <span v-else-if="pack.state === 'damaged'"> · {{ t('settings.searchPack.damaged') }}</span>
          <span v-else-if="pack.state === 'wrong_revision'"> · {{ t('settings.searchPack.wrongRevision') }}</span>
          <p v-if="consent" role="status" class="mt-1 text-muted-foreground">{{ consent === 'unknown_cost' ? t('settings.searchPack.unknownCost', { size }) : t('settings.searchPack.metered', { size }) }}</p>
        </div>
        <AppButton v-if="downloading" variant="outline" size="sm" :loading="stopping" @click="stop(true)">
          {{ t('common.actions.cancel') }}
        </AppButton>
        <template v-else-if="consent">
          <AppButton variant="outline" size="sm" @click="consent = null">{{ t('common.actions.cancel') }}</AppButton>
          <AppButton size="sm" @click="install(true)">{{ consent === 'unknown_cost' ? t('speech.packs.download') : t('settings.searchPack.useData') }}</AppButton>
        </template>
        <template v-else>
          <AppButton v-if="pack.state !== 'absent'" variant="outline" size="sm" :loading="stopping" @click="stop(false)">
            {{ t('speech.packs.remove') }}
          </AppButton>
          <AppButton v-if="pack.state !== 'ready'" size="sm" :disabled="stopping" @click="install(false)">{{ t('speech.packs.download') }}</AppButton>
        </template>
      </template>
      <AppSpinner v-else-if="!failed" />
      <p v-if="failed" role="alert" class="w-full text-sm text-destructive">{{ t('settings.searchPack.error') }}</p>
      <AppButton v-if="failed && !pack" variant="outline" size="sm" @click="failed = false; refresh()">{{ t('common.actions.retry') }}</AppButton>
    </div>
  </section>
</template>
