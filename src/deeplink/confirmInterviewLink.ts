// The question asked before an interview link from outside the app reaches
// its server: which host the link names, and whether to contact it. The deep
// link handler asks; `InterviewLinkConfirm.vue`, mounted once in `App.vue`
// while a profile is unlocked, shows it. One question at a time: a newer one
// answers the older with "no".

import { computed, shallowRef } from 'vue'

interface Question {
  host: string
  answer: (open: boolean) => void
}

const question = shallowRef<Question | null>(null)

/** Ask whether to open an interview hosted at `host`. Resolves true to open. */
export function confirmInterviewLink(host: string): Promise<boolean> {
  question.value?.answer(false)
  return new Promise(resolve => {
    const asked: Question = {
      host,
      answer: (open) => {
        if (question.value === asked) question.value = null
        resolve(open)
      },
    }
    question.value = asked
  })
}

const host = computed(() => question.value?.host ?? null)

/** The host of the open question (null when none), for the dialog that shows it. */
export function useInterviewLinkConfirm() {
  function answer(open: boolean): void {
    question.value?.answer(open)
  }
  return { host, answer }
}
