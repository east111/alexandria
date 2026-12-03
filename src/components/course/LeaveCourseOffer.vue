<script setup lang="ts">
// After the completion celebration closes, offer to leave a finished course
// that uses plugins, so its downloaded plugins can be removed. Mounted once
// in AppLayout beside CourseCompletionModal. Nothing is shown when the
// enrolment did not end completed or the course uses no plugins.
import { ref, watch } from 'vue'
import { useLocalApi } from '@/composables/useLocalApi'
import { useCourseCompletion } from '@/composables/useCourseCompletion'
import type { Enrollment } from '@/types'
import LeaveCourseDialog from './LeaveCourseDialog.vue'
import type { RequiredPlugin } from './EnrollPluginDialog.vue'

const { invoke } = useLocalApi()
const { leaveOffer, clearLeaveOffer } = useCourseCompletion()

const open = ref(false)
const pluginNames = ref<string[]>([])
const leaving = ref(false)
const error = ref<string | null>(null)

watch(leaveOffer, async (offer) => {
  open.value = false
  if (!offer) return
  try {
    const [enrollments, plugins] = await Promise.all([
      invoke<Enrollment[]>('list_enrollments', { status: 'completed' }),
      invoke<RequiredPlugin[]>('course_required_plugins', { courseId: offer.courseId }),
    ])
    if (leaveOffer.value !== offer) return
    const finished = enrollments.some(e => e.id === offer.enrollmentId)
    if (!finished || plugins.length === 0) {
      clearLeaveOffer()
      return
    }
    pluginNames.value = plugins.map(p => p.name)
    error.value = null
    open.value = true
  } catch (e) {
    console.error('leave offer failed:', e)
    clearLeaveOffer()
  }
})

async function leave() {
  const offer = leaveOffer.value
  if (!offer || leaving.value) return
  leaving.value = true
  error.value = null
  try {
    await invoke('leave_course', { enrollmentId: offer.enrollmentId })
    open.value = false
    clearLeaveOffer()
  } catch (e) {
    error.value = String(e)
  } finally {
    leaving.value = false
  }
}

function keep() {
  open.value = false
  clearLeaveOffer()
}
</script>

<template>
  <LeaveCourseDialog
    :open="open"
    :course-title="leaveOffer?.courseTitle ?? ''"
    :plugin-names="pluginNames"
    :leaving="leaving"
    :error="error"
    @leave="leave"
    @keep="keep"
  />
</template>
