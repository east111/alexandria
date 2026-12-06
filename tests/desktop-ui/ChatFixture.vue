<script setup lang="ts">
import ChatPanel from '@/components/chat/ChatPanel.vue'
import GlobalChatHost from '@/components/chat/GlobalChatHost.vue'
import { useChat } from '@/composables/useChat'

// The AI chat as the expanded workspace shows it, open on a thread whose
// history fills more than the panel.
defineProps<{ host?: boolean }>()
const chat = useChat()
chat.setOpen(true)
void chat.openThread('thread-fixture')
</script>

<template>
  <GlobalChatHost v-if="host" />
  <div v-else class="flex h-[32rem] flex-col overflow-hidden rounded-xl border border-border">
    <ChatPanel variant="expanded" />
  </div>
</template>
