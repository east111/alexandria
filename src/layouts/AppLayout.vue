<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { usePlatform } from '@/composables/usePlatform'
import { useMode } from '@/composables/useMode'
import { useAccountStatus } from '@/composables/useAccountStatus'
import { useSettings, useSetting } from '@/composables/useSettings'
import { useSettleIn } from '@/composables/useMotion'
import AppSidebar from '@/components/layout/AppSidebar.vue'
import AppTopBar from '@/components/layout/AppTopBar.vue'
import AppBottomBar from '@/components/layout/AppBottomBar.vue'
import MobileTabBar from '@/components/layout/MobileTabBar.vue'
import TutoringPiP from '@/components/layout/TutoringPiP.vue'
import GlobalChatHost from '@/components/chat/GlobalChatHost.vue'
import OmniSearch from '@/components/omni/OmniSearch.vue'
import CourseCompletionModal from '@/components/course/CourseCompletionModal.vue'
import LeaveCourseOffer from '@/components/course/LeaveCourseOffer.vue'
import UnreviewedLocaleBanner from '@/components/i18n/UnreviewedLocaleBanner.vue'
import { isFullScreenTaskRoute, isImmersiveRoute as isImmersive } from './shellRoutes'

// Route layout rules (see shellRoutes.ts): immersive routes own their
// internal layout and scrolling; full-screen tasks (the player and calls)
// also drop the top bar and tab bar at phone width.
const route = useRoute()
const isImmersiveRoute = computed(() => isImmersive(route.name))
const isTaskRoute = computed(() => isFullScreenTaskRoute(route.name))
const routeContent = ref<HTMLElement | null>(null)
const settleRoute = useSettleIn()
watch(() => route.path, () => {
  // Persistent media and assessment surfaces own their state and presentation.
  settleRoute(isImmersiveRoute.value ? null : routeContent.value)
}, { flush: 'post' })

// Sidebar collapsed state lives in the per-profile settings store
// (`ui.sidebar_collapsed`, scope=sync) so it propagates to the
// user's other devices.
const collapsedSetting = useSetting<boolean>('ui.sidebar_collapsed')
const sidebarCollapsed = computed({
  get: () => collapsedSetting.ref.value ?? false,
  set: (v: boolean) => {
    void collapsedSetting.set(v)
  },
})
const { isMobilePlatform, platform } = usePlatform()
// A tiled desktop window still needs its top bar as a drag strip.
const isDesktopWindow = !isMobilePlatform && platform !== 'unknown'

// Mode/role drive the accent strip on the shell (see main.css
// `[data-mode]` / `[data-role]`) so the active surface is obvious.
const { mode } = useMode()
const { isParent } = useAccountStatus()

onMounted(() => useSettings().initialize())

function toggleSidebar() {
  sidebarCollapsed.value = !sidebarCollapsed.value
}
</script>

<template>
  <div
    class="flex flex-col h-full overflow-hidden bg-background safe-area-top safe-area-lr"
    :data-mode="mode === 'instructor' ? 'instructor' : undefined"
    :data-role="isParent ? 'parent' : undefined"
  >
    <!-- Topbar — spans full width above everything; gone on phones during a full-screen task -->
    <div class="shrink-0" :class="{ 'hidden md:block': isTaskRoute && !isDesktopWindow }">
      <AppTopBar :sidebar-collapsed="sidebarCollapsed" @toggle-sidebar="toggleSidebar" />
    </div>

    <!-- Machine-translation review notice for unreviewed locales -->
    <UnreviewedLocaleBanner />

    <!-- Below topbar: sidebar + content side by side -->
    <div class="flex flex-1 overflow-hidden">
      <!-- Sidebar — hidden on mobile -->
      <div v-if="!isMobilePlatform" class="hidden md:flex relative h-full">
        <AppSidebar
          :collapsed="sidebarCollapsed"
          @toggle="toggleSidebar"
        />
      </div>

      <!-- Content area -->
      <!-- Scrolling pages end with room for the chat button. Immersive routes
           and full-screen tasks fill the area without bottom tab padding. -->
      <main class="flex-1 min-w-0 min-h-0" :class="[isImmersiveRoute ? 'overflow-hidden' : 'overflow-y-auto', { 'mobile-content-padding': !isImmersiveRoute && !isTaskRoute }]">
        <div ref="routeContent" :key="route.name === 'learn' ? route.path : undefined" :class="isImmersiveRoute ? 'h-full min-h-0 flex flex-col' : 'px-4 pt-6 pb-8 sm:px-6 lg:px-8'">
          <slot />
        </div>
      </main>

      <!-- Global chat: mounted once beside the routed page, so a thread and
           its draft survive navigation. Unmounted during assessments. -->
      <GlobalChatHost />
    </div>

    <AppBottomBar />

    <TutoringPiP />

    <!-- Bottom tab bar — phones only, in flow below the content; none during a full-screen task -->
    <MobileTabBar v-if="!isTaskRoute" />

    <!-- Global omni search palette (Cmd+K / Ctrl+K / "/") -->
    <OmniSearch />

    <!-- Global course-completion celebration (survives navigating away) -->
    <CourseCompletionModal />
    <LeaveCourseOffer />
  </div>
</template>
