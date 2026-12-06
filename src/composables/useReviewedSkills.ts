import { computed, onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { useLocalApi } from '@/composables/useLocalApi'
import { onProfileLocked } from '@/composables/useProfiles'
import type { DecisionTask, LearningDecisionReview, SkillSuggestion } from '@/types'

/** Enrich the submitted matches with quoted evidence. Selection stays with the caller. */
export function useReviewedSkills(source: Ref<string>, task: () => DecisionTask, local: Ref<SkillSuggestion[]>) {
  const { invoke } = useLocalApi()
  const reviewed = ref<SkillSuggestion[]>([])
  let generation = 0

  function clear() {
    generation++
    reviewed.value = []
  }

  const remove = onProfileLocked(clear)
  onBeforeUnmount(() => { clear(); remove() })
  watch([source, task], async ([text, kind]) => {
    clear()
    if (!text.trim()) return
    const request = generation
    try {
      const result = await invoke<LearningDecisionReview>('decision_learning_review', { source: text, task: kind })
      if (request !== generation || source.value !== text || task() !== kind || !result.record) return
      reviewed.value = result.record.decisions.flatMap(decision => {
        const id = decision.skill_id
        const quote = result.evidence[id]
        if (!quote || !['required', 'preferred'].includes(decision.relation.value)) return []
        return [{ skill_id: id, name: result.names[id] ?? id, matched: quote, score: 0 }]
      })
    } catch {
      // Local suggestions remain usable when the hosted review is unavailable.
    }
  })

  return computed(() => {
    const matches = new Map(local.value.map(skill => [skill.skill_id, skill]))
    for (const skill of reviewed.value) {
      const existing = matches.get(skill.skill_id)
      matches.set(skill.skill_id, existing ? { ...existing, matched: skill.matched } : skill)
    }
    return [...matches.values()]
  })
}
