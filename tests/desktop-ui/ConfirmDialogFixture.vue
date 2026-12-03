<script setup lang="ts">
import { onMounted } from 'vue'
import InterviewLinkConfirm from '@/components/organisations/InterviewLinkConfirm.vue'
import { confirmInterviewLink } from '@/deeplink/confirmInterviewLink'

// The shared confirmation dialog as the interview link question uses it, over
// a page, so its placement against the page edges can be checked.
const answers: boolean[] = []
Object.assign(window, { confirmDialogFixture: { answers } })
onMounted(() => {
  void confirmInterviewLink('cloud.example.org').then((answer) => answers.push(answer))
})
</script>

<template>
  <main class="fixture">
    <h1 class="text-xl font-semibold">Interviews</h1>
    <div v-for="n in 6" :key="n" class="card p-4">
      <p class="font-medium">Panel interview {{ n }}</p>
      <p class="text-sm text-muted-foreground">Scheduled with an organisation you applied to.</p>
    </div>
    <InterviewLinkConfirm />
  </main>
</template>

<style scoped>
.fixture { display: grid; gap: 0.75rem; max-width: 48rem; margin: 0 auto; padding: 1.5rem 1rem; }
</style>
