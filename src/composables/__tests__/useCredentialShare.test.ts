import { beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  CredentialShare,
  CredentialTrustView,
  VerifiableCredential,
  VerificationResult,
} from '@/types'
import type { ShareCandidate, ShareEnvironment } from '../useCredentialShare'

const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(command: string, args?: Record<string, unknown>) => Promise<unknown>>(),
}))

vi.mock('../useLocalApi', () => ({ useLocalApi: () => ({ invoke: mocks.invoke }) }))

const NOW = '2026-12-01T10:00:00Z'
const STATUS_DATE = '2026-11-12T08:00:00Z'

function credential(id: string, withStatus = true): VerifiableCredential {
  return {
    '@context': ['https://www.w3.org/ns/credentials/v2'],
    id,
    type: ['VerifiableCredential', 'FormalCredential'],
    issuer: 'did:key:issuer',
    validFrom: '2026-11-01T00:00:00Z',
    credentialSubject: { id: 'did:key:learner', skillId: 'rust', level: 4, score: 0.9 },
    credentialStatus: withStatus
      ? { id: 'urn:list#1', type: 'BitstringStatusListEntry', statusPurpose: 'revocation', statusListIndex: '1', statusListCredential: 'urn:list' }
      : null,
    proof: { type: 'DataIntegrityProof', cryptosuite: 'eddsa-jcs-2022', created: NOW, verificationMethod: 'did:key:issuer#k', proofPurpose: 'assertionMethod', proofValue: 'z' },
  } as VerifiableCredential
}

function candidate(id: string, name: string, issuer = 'Alice'): ShareCandidate {
  return { id, name, issuer, credential: credential(id) }
}

function result(over: Partial<VerificationResult> = {}): VerificationResult {
  return {
    credentialId: 'urn:uuid:a',
    validSignature: true,
    issuerResolved: true,
    revoked: false,
    statusValid: true,
    expired: false,
    subjectBound: true,
    integrityAnchored: false,
    suspended: false,
    superseded: false,
    verificationTime: NOW,
    statusValidFrom: STATUS_DATE,
    pendingReasons: [],
    attestation: { outcome: 'not_supplied' },
    verifiedAssuranceLevel: 'local',
    acceptanceDecision: 'accept',
    ...over,
  } as VerificationResult
}

function trustView(over: Partial<CredentialTrustView> = {}): CredentialTrustView {
  return {
    trust: { state: 'verified_issuer_signed', issuer: 'did:key:issuer', attestation: { outcome: 'not_supplied' } },
    provenance: null,
    issuer: 'did:key:issuer',
    organisation: null,
    suspension: { state: 'not_suspended' },
    coverage_statement: null,
    ...over,
  }
}

function share(over: Partial<CredentialShare> = {}, preview: Partial<CredentialShare['preview']> = {}): CredentialShare {
  return {
    share_file: '{"format_version":"alexandria-credential-bundle/2.0"}',
    link: null,
    link_withheld: { reason: 'no_verify_page' },
    preview: { result: result(), trust: trustView(), issuer_status_missing: false, ...preview },
    ...over,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(res => { resolve = res })
  return { promise, resolve }
}

function environment(over: Partial<ShareEnvironment> = {}): ShareEnvironment {
  return {
    mobile: false,
    navigator: { clipboard: { writeText: vi.fn(async () => undefined) } },
    download: vi.fn(),
    ...over,
  }
}

async function fresh(env: ShareEnvironment = environment()) {
  vi.resetModules()
  const module = await import('../useCredentialShare')
  return { flow: module.useCredentialShare(env), env }
}

const rust = candidate('urn:uuid:a', 'Rust · Level 4', 'Acme Academy')
const speaking = candidate('urn:uuid:b', 'Public speaking', 'Self')
const statistics = candidate('urn:uuid:c', 'Statistics', 'Acme Academy')
const rows = [rust, speaking, statistics]

beforeEach(() => {
  mocks.invoke.mockReset().mockResolvedValue(share())
})

describe('choosing the credential', () => {
  it('starts on the list when nothing is preselected and shares nothing yet', async () => {
    const { flow } = await fresh()
    flow.open(rows)

    expect(flow.step.value).toBe('choose')
    expect(flow.chosen.value).toBeNull()
    expect(mocks.invoke).not.toHaveBeenCalled()
  })

  it('opens on the credential chosen from the detail view', async () => {
    const { flow } = await fresh()
    await flow.open(rows, 'urn:uuid:b')

    expect(flow.step.value).toBe('preview')
    expect(flow.chosen.value?.id).toBe('urn:uuid:b')
    expect(mocks.invoke).toHaveBeenCalledWith('share_credential', { credentialId: 'urn:uuid:b' })
  })

  it('searches the list by name and issuer line', async () => {
    const { flow } = await fresh()
    flow.open(rows)

    flow.query.value = 'acme'
    expect(flow.filtered.value.map(r => r.id)).toEqual(['urn:uuid:a', 'urn:uuid:c'])
    flow.query.value = 'SPEAK'
    expect(flow.filtered.value.map(r => r.id)).toEqual(['urn:uuid:b'])
  })

  it('shares exactly the credential chosen', async () => {
    const { flow } = await fresh()
    flow.open(rows)
    await flow.choose(statistics)

    expect(mocks.invoke).toHaveBeenCalledTimes(1)
    expect(mocks.invoke).toHaveBeenCalledWith('share_credential', { credentialId: 'urn:uuid:c' })
    expect(flow.chosen.value?.id).toBe('urn:uuid:c')
  })

  it('keeps the newest choice when an earlier share answers late', async () => {
    const first = deferred<CredentialShare>()
    mocks.invoke.mockImplementationOnce(() => first.promise)
    const { flow } = await fresh()
    flow.open(rows)

    const slow = flow.choose(rust)
    await flow.back()
    await flow.choose(speaking)
    first.resolve(share({ share_file: 'stale' }))
    await slow

    expect(flow.chosen.value?.id).toBe('urn:uuid:b')
    expect(flow.share.value?.share_file).not.toBe('stale')
  })
})

describe('the preview', () => {
  it('is loading until the share arrives', async () => {
    const pending = deferred<CredentialShare>()
    mocks.invoke.mockImplementationOnce(() => pending.promise)
    const { flow } = await fresh()
    flow.open(rows)

    const done = flow.choose(rust)
    expect(flow.preview.value).toEqual({ kind: 'loading' })
    pending.resolve(share())
    await done
    expect(flow.preview.value.kind).toBe('ready')
  })

  it('reads Valid with who stands behind it and the status date', async () => {
    mocks.invoke.mockResolvedValue(share({}, {
      trust: trustView({ provenance: { kind: 'organisation', name: 'Acme', domain: 'acme.example' }, issuer: 'did:key:issuer' }),
    }))
    const { flow } = await fresh()
    await flow.open(rows, 'urn:uuid:a')

    const preview = flow.preview.value
    expect(preview.kind).toBe('ready')
    if (preview.kind !== 'ready') return
    expect(preview.verdict).toBe('valid')
    expect(preview.statusDate).toBe(STATUS_DATE)
    expect(preview.who).toEqual({
      tone: 'success',
      lines: [{ key: 'credentials.detail.trustProvenance.organisation', params: { name: 'Acme', domain: 'acme.example' } }],
    })
  })

  it('marks a self-reported credential in the caution tone without changing the verdict', async () => {
    mocks.invoke.mockResolvedValue(share({}, {
      trust: trustView({ provenance: { kind: 'self_reported', attestation: { outcome: 'not_supplied' } }, issuer: null }),
    }))
    const { flow } = await fresh()
    await flow.open(rows, 'urn:uuid:a')

    const preview = flow.preview.value
    if (preview.kind !== 'ready') throw new Error('not ready')
    expect(preview.verdict).toBe('valid')
    expect(preview.who?.tone).toBe('caution')
    expect(preview.who?.lines.map(l => l.key)).toEqual([
      'credentials.detail.trustProvenance.selfReported',
      'credentials.detail.trustProvenance.selfReportedBody',
    ])
  })

  it('says a credential that names no status list cannot be revoked', async () => {
    mocks.invoke.mockResolvedValue(share({}, { result: result({ statusValidFrom: undefined }) }))
    const { flow } = await fresh()
    const bare = { ...rust, credential: credential('urn:uuid:a', false) }
    flow.open([bare])
    await flow.choose(bare)

    const preview = flow.preview.value
    if (preview.kind !== 'ready') throw new Error('not ready')
    expect(preview.statusDate).toBeNull()
    expect(preview.namesNoStatusList).toBe(true)
  })

  it('reads Not valid with the worst reason first', async () => {
    mocks.invoke.mockResolvedValue(share({}, {
      result: result({ acceptanceDecision: 'reject', expired: true, revoked: true }),
      trust: trustView({ trust: { state: 'invalid', reasons: ['expired', 'revoked'] } }),
    }))
    const { flow } = await fresh()
    await flow.open(rows, 'urn:uuid:a')

    const preview = flow.preview.value
    if (preview.kind !== 'ready') throw new Error('not ready')
    expect(preview.verdict).toBe('not_valid')
    expect(preview.reason).toBe('revoked')
    expect(preview.who).toBeNull()
  })

  it("reads Can't confirm yet and says the issuer's status has not arrived", async () => {
    mocks.invoke.mockResolvedValue(share({}, {
      result: result({ acceptanceDecision: 'pending', statusValidFrom: undefined, pendingReasons: ['status_list_missing', 'suspension_list_missing'] }),
      trust: trustView({ trust: { state: 'pending', reasons: ['status_list_missing', 'suspension_list_missing'] } }),
      issuer_status_missing: true,
    }))
    const { flow } = await fresh()
    await flow.open(rows, 'urn:uuid:a')

    const preview = flow.preview.value
    if (preview.kind !== 'ready') throw new Error('not ready')
    expect(preview.verdict).toBe('cant_confirm')
    expect(preview.issuerStatusMissing).toBe(true)
    expect(preview.pendingReasons).toEqual(['status_list_missing', 'suspension_list_missing'])
    expect(preview.statusDate).toBeNull()
    expect(preview.namesNoStatusList).toBe(false)
  })

  it('shows the error when the share fails', async () => {
    mocks.invoke.mockRejectedValue(new Error('credential not found'))
    const { flow } = await fresh()
    await flow.open(rows, 'urn:uuid:a')

    expect(flow.preview.value).toEqual({ kind: 'error', message: 'credential not found' })
  })
})

describe('sending it', () => {
  it('offers the file only, saying links are not on this network yet, when no verify page is set', async () => {
    const { flow, env } = await fresh()
    await flow.open(rows, 'urn:uuid:a')

    expect(flow.delivery.value).toEqual({ link: null, withheld: 'no_verify_page', sheet: false })
    expect(await flow.copyLink()).toBe(false)
    expect(env.navigator.clipboard?.writeText).not.toHaveBeenCalled()
  })

  it('offers the file only, saying the credential is too large, when the link is over the limit', async () => {
    mocks.invoke.mockResolvedValue(share({ link_withheld: { reason: 'too_long', length: 9_300, limit: 8_000 } }))
    const { flow } = await fresh()
    await flow.open(rows, 'urn:uuid:a')

    expect(flow.delivery.value).toEqual({ link: null, withheld: 'too_long', sheet: false })
  })

  it('copies the link when one is offered', async () => {
    mocks.invoke.mockResolvedValue(share({ link: 'https://verify.example/#v1.abc', link_withheld: null }))
    const { flow, env } = await fresh()
    await flow.open(rows, 'urn:uuid:a')

    expect(flow.delivery.value.link).toBe('https://verify.example/#v1.abc')
    expect(await flow.copyLink()).toBe(true)
    expect(env.navigator.clipboard?.writeText).toHaveBeenCalledWith('https://verify.example/#v1.abc')
  })

  it('saves the share file as JSON named after the credential', async () => {
    const { flow, env } = await fresh()
    await flow.open(rows, 'urn:uuid:a')

    flow.saveFile()
    expect(env.download).toHaveBeenCalledWith(
      'rust-level-4-credential.json',
      '{"format_version":"alexandria-credential-bundle/2.0"}',
    )
  })

  it('uses the system share sheet on a phone whose web view offers it', async () => {
    const shareSheet = vi.fn(async () => undefined)
    const env = environment({
      mobile: true,
      navigator: { share: shareSheet, canShare: () => true, clipboard: { writeText: vi.fn(async () => undefined) } },
    })
    mocks.invoke.mockResolvedValue(share({ link: 'https://verify.example/#v1.abc', link_withheld: null }))
    const { flow } = await fresh(env)
    await flow.open(rows, 'urn:uuid:a')

    expect(flow.delivery.value.sheet).toBe(true)
    expect(await flow.shareSheet()).toBe(true)
    const [data] = shareSheet.mock.calls[0] as unknown as [ShareData]
    expect(data.url).toBe('https://verify.example/#v1.abc')
    expect(data.files?.[0]?.name).toBe('rust-level-4-credential.json')
  })

  it('keeps copy and save where the web view has no share sheet', async () => {
    const { flow } = await fresh(environment({ mobile: true }))
    await flow.open(rows, 'urn:uuid:a')

    expect(flow.delivery.value.sheet).toBe(false)
    expect(await flow.shareSheet()).toBe(false)
  })

  it('does not offer the share sheet on desktop', async () => {
    const env = environment({ navigator: { share: vi.fn(async () => undefined), canShare: () => true } })
    const { flow } = await fresh(env)
    await flow.open(rows, 'urn:uuid:a')

    expect(flow.delivery.value.sheet).toBe(false)
  })

  it('treats dismissing the share sheet as no error', async () => {
    const dismissed = Object.assign(new Error('cancelled'), { name: 'AbortError' })
    const env = environment({
      mobile: true,
      navigator: { share: vi.fn(async () => { throw dismissed }), canShare: () => true },
    })
    const { flow } = await fresh(env)
    await flow.open(rows, 'urn:uuid:a')

    expect(await flow.shareSheet()).toBe(false)
    expect(flow.actionError.value).toBeNull()
  })
})
