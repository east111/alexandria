import { computed, readonly, ref, shallowRef } from 'vue'
import { useCredentials } from './useCredentials'
import { isMobilePlatform } from './usePlatform'
import { downloadTextFile } from '@/utils/downloadFile'
import type {
  CredentialShare,
  CredentialTrustView,
  TrustInvalidReason,
  VerifiableCredential,
  VerificationPendingReason,
  VerificationResult,
} from '@/types'

/**
 * The share flow (docs/credential-share-spec.md, Flow): choose one
 * credential, preview what the person checking it will see, then send a link
 * or the share file.
 *
 * The backend builds the share and verifies it as a checker would
 * (`share_credential`); this composable only decides what the flow shows
 * from that answer. State is per instance: the share dialog owns one.
 */

/** One row of the chooser, already worded by the view. */
export interface ShareCandidate {
  id: string
  /** The credential's name, as the Credentials page words it. */
  name: string
  /** Who issued it and when, as the page words it. */
  issuer: string
  credential: VerifiableCredential
}

/** The parts of `navigator` the flow uses, so tests can stand in for it. */
export interface ShareNavigator {
  share?: (data: ShareData) => Promise<void>
  canShare?: (data?: ShareData) => boolean
  clipboard?: { writeText: (text: string) => Promise<void> }
}

export interface ShareEnvironment {
  /** A phone build: the system share sheet replaces copy and save there. */
  mobile: boolean
  navigator: ShareNavigator
  /** Saves a text file: the same path the credential export uses. */
  download: (name: string, text: string) => void
}

/** The three verdicts of the verification wording table. */
export type ShareVerdict = 'valid' | 'not_valid' | 'cant_confirm'

/** An existing sentence, by key, with its parameters. */
export interface Sentence {
  key: string
  params?: Record<string, string>
}

/** Who stands behind the credential, in the app's provenance sentences. */
export interface WhoLine {
  /** `caution` for a self-reported credential; the verdict is not changed by it. */
  tone: 'success' | 'primary' | 'caution' | 'neutral'
  lines: Sentence[]
}

export type SharePreviewState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | {
      kind: 'ready'
      verdict: ShareVerdict
      /** The one reason for Not valid, worst first. */
      reason: TrustInvalidReason | null
      /** What is missing, for Can't confirm yet. */
      pendingReasons: VerificationPendingReason[]
      /** The device lacks the issuer's signed status; sharing later includes it. */
      issuerStatusMissing: boolean
      /** The issuer's status date the verdict rests on (`statusValidFrom`). */
      statusDate: string | null
      /** Valid, and the credential names no status list, so it cannot be revoked. */
      namesNoStatusList: boolean
      /** Shown for Valid and Can't confirm yet; Not valid carries its reason instead. */
      who: WhoLine | null
    }

export interface ShareDelivery {
  link: string | null
  /** Why only the file is offered. */
  withheld: 'no_verify_page' | 'too_long' | null
  /** The system share sheet replaces copy and save. */
  sheet: boolean
}

/** Not valid reasons, worst first, as the wording table orders them. */
const REASON_ORDER: TrustInvalidReason[] = [
  'invalid_signature',
  'issuer_unresolved',
  'revoked',
  'suspended',
  'expired',
]

function verdictOf(result: VerificationResult): ShareVerdict {
  switch (result.acceptanceDecision) {
    case 'accept': return 'valid'
    case 'reject': return 'not_valid'
    default: return 'cant_confirm'
  }
}

/** The single reason sentence for a rejected credential, worst first. */
export function worstReason(result: VerificationResult, view: CredentialTrustView): TrustInvalidReason | null {
  const reasons = new Set<TrustInvalidReason>(view.trust.state === 'invalid' ? view.trust.reasons : [])
  if (!result.validSignature) reasons.add('invalid_signature')
  if (!result.issuerResolved) reasons.add('issuer_unresolved')
  if (result.revoked) reasons.add('revoked')
  if (result.suspended) reasons.add('suspended')
  if (result.expired) reasons.add('expired')
  for (const reason of REASON_ORDER) if (reasons.has(reason)) return reason
  const [first] = reasons
  return first ?? null
}

/**
 * Who stands behind the credential, in the sentences the credential view
 * already uses. `issuer` is null when the credential's issuer is its holder.
 */
export function whoStandsBehind(view: CredentialTrustView): WhoLine | null {
  const provenance = view.provenance
  const signedBy: Sentence[] = view.issuer
    ? [{ key: 'credentials.detail.trustProvenance.signedBy', params: { issuer: view.issuer } }]
    : []
  if (provenance?.kind === 'organisation') {
    return {
      tone: 'success',
      lines: [{ key: 'credentials.detail.trustProvenance.organisation', params: { name: provenance.name, domain: provenance.domain } }],
    }
  }
  if (provenance?.kind === 'self_reported' || (!provenance && !view.issuer)) {
    return {
      tone: 'caution',
      lines: [
        { key: 'credentials.detail.trustProvenance.selfReported' },
        { key: 'credentials.detail.trustProvenance.selfReportedBody' },
      ],
    }
  }
  if (provenance?.kind === 'device_attested') {
    return { tone: 'primary', lines: [{ key: 'credentials.detail.trustProvenance.deviceAttested' }, ...signedBy] }
  }
  switch (view.organisation?.outcome) {
    case 'key_not_listed':
      return { tone: 'neutral', lines: [...signedBy, { key: 'credentials.detail.trustProvenance.keyNotListed' }] }
    case 'wrong_domain':
    case 'invalid_descriptor':
    case 'descriptor_not_supplied':
      return { tone: 'neutral', lines: [...signedBy, { key: 'credentials.detail.trustProvenance.organisationUnchecked' }] }
  }
  return signedBy.length ? { tone: 'neutral', lines: signedBy } : null
}

function namesStatusList(credential: VerifiableCredential): boolean {
  const status = credential.credentialStatus
  return Array.isArray(status) ? status.length > 0 : !!status
}

/** `Rust · Level 4` → `rust-level-4-credential.json`; letters of any script are kept. */
export function shareFileName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
  return `${slug ? `${slug}-` : ''}credential.json`
}

function isDismissal(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

function defaultEnvironment(): ShareEnvironment {
  return {
    mobile: isMobilePlatform,
    navigator: typeof navigator === 'undefined' ? {} : navigator,
    download: (name, text) => downloadTextFile(name, text),
  }
}

export function useCredentialShare(env: ShareEnvironment = defaultEnvironment()) {
  const api = useCredentials()

  const candidates = shallowRef<ShareCandidate[]>([])
  const query = ref('')
  const chosen = shallowRef<ShareCandidate | null>(null)
  const share = shallowRef<CredentialShare | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  /** A failed copy or share sheet; dismissing the sheet is not one. */
  const actionError = ref<string | null>(null)
  /** Ignores a share that answers after the learner chose another credential. */
  let generation = 0

  const filtered = computed(() => {
    const q = query.value.trim().toLowerCase()
    if (!q) return candidates.value
    return candidates.value.filter(row =>
      `${row.name} ${row.issuer}`.toLowerCase().includes(q),
    )
  })

  const step = computed(() => (chosen.value ? 'preview' : 'choose'))

  const preview = computed((): SharePreviewState => {
    if (!chosen.value) return { kind: 'idle' }
    if (loading.value) return { kind: 'loading' }
    if (error.value) return { kind: 'error', message: error.value }
    const value = share.value
    if (!value) return { kind: 'idle' }
    const { result, trust, issuer_status_missing } = value.preview
    const verdict = verdictOf(result)
    return {
      kind: 'ready',
      verdict,
      reason: verdict === 'not_valid' ? worstReason(result, trust) : null,
      pendingReasons: verdict === 'cant_confirm' ? result.pendingReasons : [],
      issuerStatusMissing: verdict === 'cant_confirm' && issuer_status_missing,
      statusDate: result.statusValidFrom ?? null,
      namesNoStatusList: verdict === 'valid' && !result.statusValidFrom && !namesStatusList(chosen.value.credential),
      who: verdict === 'not_valid' ? null : whoStandsBehind(trust),
    }
  })

  const fileName = computed(() => shareFileName(chosen.value?.name ?? ''))

  function sheetData(value: CredentialShare): ShareData | null {
    const nav = env.navigator
    if (!env.mobile || typeof nav.share !== 'function') return null
    const data: ShareData = {}
    if (typeof File === 'function') {
      const file = new File([value.share_file], fileName.value, { type: 'application/json' })
      if (nav.canShare?.({ files: [file] })) data.files = [file]
    }
    if (value.link) data.url = value.link
    return data.files || data.url ? data : null
  }

  const delivery = computed((): ShareDelivery => {
    const value = share.value
    if (!value || loading.value) return { link: null, withheld: null, sheet: false }
    return {
      link: value.link,
      withheld: value.link ? null : value.link_withheld?.reason ?? null,
      sheet: sheetData(value) !== null,
    }
  })

  /** Start the flow; from a credential's detail view `preselectedId` skips the list. */
  async function open(rows: ShareCandidate[], preselectedId?: string) {
    generation += 1
    candidates.value = rows
    query.value = ''
    chosen.value = null
    share.value = null
    error.value = null
    actionError.value = null
    loading.value = false
    const preselected = preselectedId ? rows.find(row => row.id === preselectedId) : undefined
    if (preselected) await choose(preselected)
  }

  async function choose(row: ShareCandidate) {
    const mine = ++generation
    chosen.value = row
    share.value = null
    error.value = null
    actionError.value = null
    loading.value = true
    const value = await api.share(row.id)
    if (mine !== generation) return
    share.value = value
    error.value = value ? null : api.error.value
    loading.value = false
  }

  /** Back to the list. */
  async function back() {
    generation += 1
    chosen.value = null
    share.value = null
    error.value = null
    actionError.value = null
    loading.value = false
  }

  async function copyLink(): Promise<boolean> {
    const link = share.value?.link
    const clipboard = env.navigator.clipboard
    if (!link || !clipboard) return false
    actionError.value = null
    try {
      await clipboard.writeText(link)
      return true
    } catch (e) {
      actionError.value = e instanceof Error ? e.message : String(e)
      return false
    }
  }

  function saveFile(): boolean {
    const value = share.value
    if (!value) return false
    env.download(fileName.value, value.share_file)
    return true
  }

  /** Open the system share sheet; false when it is unavailable or dismissed. */
  async function shareSheet(): Promise<boolean> {
    const value = share.value
    const data = value ? sheetData(value) : null
    if (!data || !env.navigator.share) return false
    actionError.value = null
    try {
      await env.navigator.share(data)
      return true
    } catch (e) {
      if (!isDismissal(e)) actionError.value = e instanceof Error ? e.message : String(e)
      return false
    }
  }

  return {
    query,
    candidates: readonly(candidates),
    filtered,
    step,
    chosen: readonly(chosen),
    share: readonly(share),
    preview,
    delivery,
    fileName,
    actionError: readonly(actionError),
    open,
    choose,
    back,
    copyLink,
    saveFile,
    shareSheet,
  }
}
