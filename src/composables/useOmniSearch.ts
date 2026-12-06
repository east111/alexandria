import { ref, computed, readonly } from 'vue'
import { useLocalApi } from '@/composables/useLocalApi'
import { onProfileLocked } from '@/composables/useProfiles'
import type { Course, CatalogEntry, SkillInfo, Classroom, DecisionJudgment } from '@/types'

/**
 * A single result surfaced by the omni search palette.
 */
export interface OmniSearchResult {
  id: string
  type: 'skill' | 'course' | 'catalog' | 'classroom'
  title: string
  subtitle?: string
  icon?: string
  route: string
}

interface KeywordHit {
  kind: OmniSearchResult['type']
  id: string
  title: string
}

const GROUP_ORDER: OmniSearchResult['type'][] = [
  'skill',
  'course',
  'catalog',
  'classroom',
]

const GROUP_LABELS: Record<OmniSearchResult['type'], string> = {
  skill: 'Skills',
  course: 'Courses',
  catalog: 'Public catalog',
  classroom: 'Classrooms',
}

const PER_DOMAIN_LIMIT = 5
const CANDIDATE_LIMIT = 20
const DEBOUNCE_MS = 150
const RECENT_KEY = 'alexandria:omni-search-recents'
const MAX_RECENTS = 8

// ── Singleton state ────────────────────────────────────────────────

const isOpen = ref(false)
const query = ref('')
const results = ref<OmniSearchResult[]>([])
const ranked = ref(false)
const loading = ref(false)
const selectedIndex = ref(0)
const recents = ref<OmniSearchResult[]>(loadRecents())

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let interactionToken = 0
let activeQueryToken = 0
let profileGeneration = 0

// ── Public composable ──────────────────────────────────────────────

export function useOmniSearch() {
  const { invoke } = useLocalApi()

  /** Visible items — either search results or recent items when empty. */
  const visibleItems = computed<OmniSearchResult[]>(() => {
    if (query.value.trim().length > 0) return results.value
    return recents.value
  })

  /** Keep the cross-domain rank order when the index returns hits. */
  const groupedItems = computed<{ type: OmniSearchResult['type'] | 'ranked'; label: string; items: OmniSearchResult[] }[]>(() => {
    const items = visibleItems.value
    if (query.value.trim() && ranked.value) return [{ type: 'ranked' as const, label: '', items }]
    const groups: { type: OmniSearchResult['type']; label: string; items: OmniSearchResult[] }[] = []
    for (const type of GROUP_ORDER) {
      const items_for_type = items.filter(i => i.type === type)
      if (items_for_type.length > 0) {
        groups.push({ type, label: GROUP_LABELS[type], items: items_for_type })
      }
    }
    return groups
  })

  function open() {
    isOpen.value = true
    selectedIndex.value = 0
  }

  function close() {
    activeQueryToken += 1
    isOpen.value = false
    query.value = ''
    results.value = []
    selectedIndex.value = 0
    if (debounceTimer) {
      clearTimeout(debounceTimer)
      debounceTimer = null
    }
  }

  function setQuery(q: string) {
    activeQueryToken += 1
    query.value = q
    selectedIndex.value = 0
    if (debounceTimer) clearTimeout(debounceTimer)
    const trimmed = q.trim()
    if (!trimmed) {
      activeQueryToken += 1
      results.value = []
      loading.value = false
      return
    }
    debounceTimer = setTimeout(() => {
      void runQuery(trimmed)
    }, DEBOUNCE_MS)
  }

  /** Move the selected index by +1 or -1 with wrap-around. */
  function navigate(direction: 1 | -1) {
    interactionToken += 1
    const total = visibleItems.value.length
    if (total === 0) return
    const next = (selectedIndex.value + direction + total) % total
    selectedIndex.value = next
  }

  /** Select the currently highlighted item — returns the route or null. */
  function select(): string | null {
    const item = visibleItems.value[selectedIndex.value]
    if (!item) return null
    addRecent(item)
    close()
    return item.route
  }

  /** Directly select a result by index (used on click). */
  function selectAt(index: number): string | null {
    const item = visibleItems.value[index]
    if (!item) return null
    addRecent(item)
    close()
    return item.route
  }

  async function runQuery(q: string) {
    const token = ++activeQueryToken
    const generation = profileGeneration
    const current = () => token === activeQueryToken && generation === profileGeneration
    loading.value = true
    try {
      const substringRequest = Promise.all([
        invoke<SkillInfo[]>('list_skills', { search: q }).catch(() => []),
        invoke<Course[]>('list_courses').catch(() => []),
        invoke<CatalogEntry[]>('search_catalog', { query: q, limit: CANDIDATE_LIMIT }).catch(() => []),
        invoke<Classroom[]>('classroom_list').catch(() => []),
      ])

      const keywordRequest = invoke<KeywordHit[]>('keyword_search', { query: q }).catch(() => [])
      const [skills, courses, catalog, classrooms] = await substringRequest
      if (!current()) return

      const lower = q.toLowerCase()
      const substrings: OmniSearchResult[] = [
        ...skills.slice(0, CANDIDATE_LIMIT).map(skillToResult),
        ...courses
          .filter(c => matchesCourse(c, lower))
          .slice(0, CANDIDATE_LIMIT)
          .map(courseToResult),
        ...catalog.slice(0, CANDIDATE_LIMIT).map(catalogToResult),
        ...classrooms
          .filter(c => matchesClassroom(c, lower))
          .slice(0, CANDIDATE_LIMIT)
          .map(classroomToResult),
      ]

      // Publish the existing search as soon as it finishes, even if the index is unavailable.
      ranked.value = false
      results.value = limitByDomain(substrings, PER_DOMAIN_LIMIT)
      selectedIndex.value = 0
      loading.value = false
      const interaction = interactionToken
      const hits = await keywordRequest
      if (!current()) return

      const keywords = keywordResults(hits, substrings, courses, classrooms)
      const seenRoutes = new Set<string>()
      const merged = keywords.length ? [...keywords, ...substrings].filter(item => {
        if (seenRoutes.has(item.route)) return false
        seenRoutes.add(item.route)
        return true
      }) : substrings
      const candidates = limitByDomain(merged, CANDIDATE_LIMIT)
      if (interaction === interactionToken && keywords.length) {
        ranked.value = true
        results.value = limitByDomain(candidates, PER_DOMAIN_LIMIT)
      }
      // Keep the existing optional check separate. Keyboard navigation freezes the visible order.
      void invoke<Record<string, DecisionJudgment>>('decision_search', {
        query: q, candidates: candidates.map(item => ({ id: item.id, title: item.title, description: item.subtitle ?? '' })),
      }).then(ranks => {
        if (!current() || interaction !== interactionToken || query.value.trim() !== q || !Object.keys(ranks).length) return
        const score = (item: OmniSearchResult) => ranks[item.id]?.probabilities.relevant ?? 0
        const rescored = [...candidates].sort((a, b) => score(b) - score(a))
        const ordered = keywords.length ? rescored : GROUP_ORDER.flatMap(type => rescored.filter(item => item.type === type))
        results.value = limitByDomain(ordered, PER_DOMAIN_LIMIT)
      }).catch(() => { /* Keep local results when disabled, uncertain, or unavailable. */ })
    } finally {
      if (current()) loading.value = false
    }
  }

  return {
    isOpen: readonly(isOpen),
    query: readonly(query),
    results: readonly(results),
    loading: readonly(loading),
    selectedIndex: readonly(selectedIndex),
    visibleItems,
    groupedItems,
    recents: readonly(recents),
    open,
    close,
    setQuery,
    navigate,
    select,
    selectAt,
  }
}

function limitByDomain(items: OmniSearchResult[], limit: number): OmniSearchResult[] {
  const counts = new Map<OmniSearchResult['type'], number>()
  return items.filter(item => {
    const n = counts.get(item.type) ?? 0
    if (n >= limit) return false
    counts.set(item.type, n + 1)
    return true
  })
}

function keywordResults(
  hits: KeywordHit[], substrings: OmniSearchResult[], courses: Course[], classrooms: Classroom[],
): OmniSearchResult[] {
  if (!hits.length) return []
  const byId = new Map(substrings.map(item => [item.id, item]))
  const byCourse = new Map(courses.map(course => [course.id, course]))
  const byClassroom = new Map(classrooms.map(room => [room.id, room]))
  const keywords: OmniSearchResult[] = []
  for (const hit of hits) {
    const id = hit.kind + ':' + hit.id
    if (hit.kind === 'skill') {
      keywords.push(byId.get(id) ?? { id, type: hit.kind, title: hit.title, route: '/skills/' + hit.id })
    } else if (hit.kind === 'catalog') {
      keywords.push(byId.get(id) ?? { id, type: hit.kind, title: hit.title, route: '/courses/' + hit.id })
    } else if (hit.kind === 'course') {
      const course = byCourse.get(hit.id)
      if (course) keywords.push(courseToResult(course))
    } else {
      const room = byClassroom.get(hit.id)
      if (room) keywords.push(classroomToResult(room))
    }
  }
  return keywords
}

// ── Mappers ────────────────────────────────────────────────────────

function skillToResult(s: SkillInfo): OmniSearchResult {
  const parts: string[] = []
  if (s.bloom_level) parts.push(capitalize(s.bloom_level))
  if (s.subject_name) parts.push(s.subject_name)
  return {
    id: `skill:${s.id}`,
    type: 'skill',
    title: s.name,
    subtitle: parts.join(' · ') || undefined,
    route: `/skills/${s.id}`,
  }
}

function courseToResult(c: Course): OmniSearchResult {
  return {
    id: `course:${c.id}`,
    type: 'course',
    title: c.title,
    subtitle: c.author_name || c.description || undefined,
    route: `/courses/${c.id}`,
  }
}

function catalogToResult(c: CatalogEntry): OmniSearchResult {
  return {
    id: `catalog:${c.course_id}`,
    type: 'catalog',
    title: c.title,
    subtitle: c.description || undefined,
    route: `/courses/${c.course_id}`,
  }
}

function classroomToResult(c: Classroom): OmniSearchResult {
  return {
    id: `classroom:${c.id}`,
    type: 'classroom',
    title: c.name,
    subtitle: c.description || undefined,
    icon: c.icon_emoji || undefined,
    route: `/classrooms/${c.id}`,
  }
}

// ── Client-side filters (for domains without backend search) ───────

function matchesCourse(c: Course, lower: string): boolean {
  if (c.title.toLowerCase().includes(lower)) return true
  if (c.description?.toLowerCase().includes(lower)) return true
  if (c.author_name?.toLowerCase().includes(lower)) return true
  if (c.tags?.some(t => t.toLowerCase().includes(lower))) return true
  return false
}

function matchesClassroom(c: Classroom, lower: string): boolean {
  if (c.name.toLowerCase().includes(lower)) return true
  if (c.description?.toLowerCase().includes(lower)) return true
  return false
}

// ── Recents (per-profile settings, scope=sync) ─────────────────────
//
// Read from localStorage first as a synchronous cache so the
// omni-search opens with results before the per-profile settings
// store hydrates. `initOmniRecentsFromSettings` (called from
// App.vue after profile unlock) reconciles with the canonical value.
// Recents that point at a result type this build no longer produces are
// dropped rather than rendered as dead links.

function isKnownResult(item: OmniSearchResult): boolean {
  return GROUP_ORDER.includes(item.type)
}

function loadRecents(): OmniSearchResult[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(RECENT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as OmniSearchResult[]
    return Array.isArray(parsed) ? parsed.filter(isKnownResult).slice(0, MAX_RECENTS) : []
  } catch {
    return []
  }
}

function saveRecents(items: OmniSearchResult[], generation: number) {
  if (generation !== profileGeneration) return
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(items))
  } catch {
    // storage may be disabled in some contexts — silently ignore
  }
  // Persist into the per-profile settings store so the same recents
  // follow the user across their other devices.
  void (async () => {
    const { setSetting } = await import('./useSettings').then((m) => m.useSettings())
    if (generation !== profileGeneration) return
    setSetting('ui.omni_recents', JSON.stringify(items)).catch(() => {
      /* no profile yet — settings store rejects writes pre-unlock */
    })
  })()
}

/** Reconcile in-memory recents with the per-profile settings store. */
export async function initOmniRecentsFromSettings(): Promise<void> {
  const generation = profileGeneration
  const mod = await import('./useSettings')
  const { entries, initialize } = mod.useSettings()
  await initialize()
  if (generation !== profileGeneration) return

  // Clear localStorage + in-memory cache up-front so a previous
  // profile's recents do not bleed into a fresh one before sync
  // populates the canonical list.
  recents.value = []
  try {
    if (typeof window !== 'undefined') window.localStorage.removeItem(RECENT_KEY)
  } catch {
    /* localStorage may be disabled */
  }

  const found = entries.value.find((e) => e.key === 'ui.omni_recents')
  if (!found || found.is_default) {
    // Profile has no recents yet — leave the cleared cache.
    return
  }
  try {
    const parsed = JSON.parse(found.current_value) as OmniSearchResult[]
    if (Array.isArray(parsed)) {
      recents.value = parsed.filter(isKnownResult).slice(0, MAX_RECENTS)
    }
  } catch {
    /* keep cleared value */
  }
}

function addRecent(item: OmniSearchResult) {
  const generation = profileGeneration
  const existing = recents.value.filter(r => r.id !== item.id)
  const next = [item, ...existing].slice(0, MAX_RECENTS)
  recents.value = next
  saveRecents(next, generation)
}

onProfileLocked(() => {
  profileGeneration += 1
  activeQueryToken += 1
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = null
  isOpen.value = false
  query.value = ''
  results.value = []
  loading.value = false
  selectedIndex.value = 0
  recents.value = []
  try {
    if (typeof window !== 'undefined') window.localStorage.removeItem(RECENT_KEY)
  } catch {
    // Local storage may be disabled.
  }
})

// ── Utils ──────────────────────────────────────────────────────────

function capitalize(s: string): string {
  return s.length === 0 ? s : s.charAt(0).toUpperCase() + s.slice(1)
}
