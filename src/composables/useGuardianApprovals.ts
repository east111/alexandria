// The guardian approval queue from both sides: what this profile asked its
// guardians (ward side) and what its children asked it (guardian side).
// Requests travel at guardian sync; a notification about one refreshes both
// lists so an open page follows along.

import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { computed, readonly, ref } from 'vue'

import type {
  GuardianAnswer,
  GuardianRequestKind,
  GuardianWardRequest,
  WardApproval,
} from '@/types'

import { useAccountStatus } from './useAccountStatus'
import { useGuardian } from './useGuardian'
import { useLocalApi } from './useLocalApi'
import { onProfileLocked, onProfileReady } from './useProfiles'

const { invoke } = useLocalApi()

const mine = ref<WardApproval[]>([])
const fromChildren = ref<GuardianWardRequest[]>([])
let profileGeneration = 0
let unlisten: UnlistenFn | null = null

/** Requests waiting on this profile as a guardian, for the sidebar count. */
const waitingCount = computed(() => fromChildren.value.filter(r => r.status === 'pending').length)

async function refreshMine(): Promise<WardApproval[]> {
  const generation = profileGeneration
  try {
    const rows = await invoke<WardApproval[]>('guardian_my_requests')
    if (generation === profileGeneration) mine.value = rows
  } catch {
    if (generation === profileGeneration) mine.value = []
  }
  return mine.value
}

async function refreshFromChildren(): Promise<GuardianWardRequest[]> {
  const generation = profileGeneration
  try {
    const rows = await invoke<GuardianWardRequest[]>('guardian_list_requests')
    if (generation === profileGeneration) fromChildren.value = rows
  } catch {
    if (generation === profileGeneration) fromChildren.value = []
  }
  return fromChildren.value
}

async function refresh(): Promise<void> {
  await Promise.all([refreshMine(), refreshFromChildren()])
}

/** The newest request this profile made about one subject, if any. */
function latestFor(kind: GuardianRequestKind, subject: string) {
  let found: (typeof mine.value)[number] | null = null
  for (const r of mine.value) {
    if (r.kind !== kind || r.subject !== subject) continue
    if (!found || r.requested_at > found.requested_at) found = r
  }
  return found
}

/** Ward side: take back a request no guardian has answered. */
async function cancel(requestId: string): Promise<void> {
  await invoke<WardApproval>('guardian_cancel_request', { requestId })
  await refreshMine()
}

/** Ward side: hide an answered request's notice. */
async function dismiss(requestId: string): Promise<void> {
  await invoke('guardian_dismiss_request', { requestId })
  await refreshMine()
}

/** Guardian side: allow, don't allow, or withdraw a child's request. */
async function answer(request: { id: string; link_id: string }, reply: GuardianAnswer): Promise<void> {
  await invoke('guardian_answer_request', {
    requestId: request.id,
    linkId: request.link_id,
    answer: reply,
  })
  await refreshFromChildren()
}

async function startListening() {
  if (unlisten) return
  try {
    unlisten = await listen<{ row?: { kind?: string } }>('notifications:new', (event) => {
      if (event.payload.row?.kind?.startsWith('guardian_approval_')) void refresh()
    })
  } catch {
    // No event bridge (tests, browser preview): pages refresh on their own.
  }
}

onProfileReady(() => {
  void startListening()
  void refresh()
})
onProfileLocked(() => {
  profileGeneration += 1
  mine.value = []
  fromChildren.value = []
  unlisten?.()
  unlisten = null
})

export function useGuardianApprovals() {
  return {
    mine: readonly(mine),
    fromChildren: readonly(fromChildren),
    waitingCount,
    refresh,
    refreshMine,
    refreshFromChildren,
    latestFor,
    cancel,
    dismiss,
    answer,
  }
}

/**
 * Whether this profile is supervised (a minor, or linked to a guardian) and
 * who its requests go to: the one guardian's name, or "several". The backend
 * applies the same rule; this only chooses the words.
 */
export function useSupervision() {
  const { isMinor } = useAccountStatus()
  const { guardians } = useGuardian()
  const active = computed(() => guardians.value.filter(l => l.status === 'active'))
  return {
    supervised: computed(() => isMinor.value || active.value.length > 0),
    severalGuardians: computed(() => active.value.length > 1),
    /** The one guardian's name, or null when there is none or several. */
    guardianName: computed(() => (active.value.length === 1 ? active.value[0]!.peer_display_name ?? null : null)),
  }
}
