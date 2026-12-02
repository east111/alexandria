#!/usr/bin/env node
// Verify an Alexandria credential with nothing but Node's standard library.
//
// No Alexandria code, no Alexandria server, no npm packages. The credential
// is a W3C Verifiable Credential (Data Model 2.0) secured with a Data
// Integrity proof, cryptosuite `eddsa-jcs-2022`, so the whole check is three
// standard primitives — JCS (RFC 8785), SHA-256 and Ed25519 — plus the
// did:key encoding (multibase base58btc, multicodec 0xed01). Revocation is a
// Bitstring Status List. The algorithm is the W3C one, restated with the test
// vectors in crates/alexandria-verify/tests/vectors/README.md; this file is an
// independent implementation of it.
//
//   node scripts/demo/verify-credential.mjs <file.json> [--at 2026-10-09T00:00:00Z]
//
// <file.json> may be: a bare credential, an array of credentials, or the
// bundle the app exports from Credentials → Export (which also carries the
// status lists, so revocation can be checked offline). The bundle comes from
// the person presenting it, so a list in it counts for a credential only as a
// document that credential's issuer signed for that entry; anything else
// leaves the credential pending. Unsigned `status_lists` rows are never read.
//
// A credential whose `statusListCredential` is an https URL names a list the
// issuer publishes; this fetches it (plain GET, one request per list), checks
// that what came back is that list signed by that issuer, and reads the bit.
// It fetches even when a bundle carries a copy of the list: the copy is the
// list as of export, and a revocation made after the export is only on the
// host. The fetched list replaces the copy unless it is older than the copy.
// `--offline` skips the fetch: a bundle's copy is used, and a list nobody
// supplied is reported as pending.
//
// Output, per credential: who issued it, to whom, what it claims, whether the
// signature verifies against the issuer's did:key, whether it is in its
// validity window, and its revocation status with where that list came from.
// Three separate answers on purpose; never one green tick.

import { readFileSync } from 'node:fs'
import { createHash, createPublicKey, verify as cryptoVerify } from 'node:crypto'
import { gunzipSync } from 'node:zlib'

// ---------- JCS (RFC 8785) ----------
export function jcs(value) {
  if (value === null || typeof value === 'boolean') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('JCS: non-finite number')
    return JSON.stringify(value) // ES6 Number::toString, which is what RFC 8785 specifies
  }
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(jcs).join(',')}]`
  if (typeof value === 'object') {
    // Keys sort by UTF-16 code units, which is JavaScript's default string order.
    const keys = Object.keys(value).sort()
    return `{${keys.map((k) => `${JSON.stringify(k)}:${jcs(value[k])}`).join(',')}}`
  }
  throw new Error(`JCS: unsupported value ${typeof value}`)
}

// ---------- base58btc + did:key ----------
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
export function base58Decode(text) {
  let n = 0n
  for (const ch of text) {
    const i = ALPHABET.indexOf(ch)
    if (i < 0) throw new Error(`base58: bad character ${ch}`)
    n = n * 58n + BigInt(i)
  }
  const bytes = []
  while (n > 0n) { bytes.unshift(Number(n & 0xffn)); n >>= 8n }
  for (const ch of text) { if (ch === '1') bytes.unshift(0); else break }
  return Uint8Array.from(bytes)
}

/** did:key:z6Mk… → 32-byte Ed25519 public key. */
export function didKeyToPublicKey(did) {
  const m = /^did:key:z([1-9A-HJ-NP-Za-km-z]+)$/.exec(did)
  if (!m) throw new Error(`not a did:key: ${did}`)
  const decoded = base58Decode(m[1])
  if (decoded.length !== 34 || decoded[0] !== 0xed || decoded[1] !== 0x01) {
    throw new Error('did:key is not an Ed25519 key (expected multicodec 0xed01)')
  }
  return decoded.slice(2)
}

/** The issuer's DID: `issuer` itself, or the `id` of an issuer object (VC 2.0). */
export function issuerId(vc) {
  const issuer = vc?.issuer
  return issuer && typeof issuer === 'object' ? issuer.id ?? null : issuer ?? null
}

function b64urlDecode(s) {
  return new Uint8Array(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/'), 'base64'))
}

function ed25519Verify(publicKey, message, signature) {
  // Raw Ed25519 public key → SubjectPublicKeyInfo DER, which node:crypto accepts.
  const spkiPrefix = Buffer.from('302a300506032b6570032100', 'hex')
  const key = createPublicKey({ key: Buffer.concat([spkiPrefix, Buffer.from(publicKey)]), format: 'der', type: 'spki' })
  return cryptoVerify(null, Buffer.from(message), key, Buffer.from(signature))
}

// ---------- the check ----------
/**
 * Verify one credential.
 * @param {object} vc the signed credential
 * @param {object} [context] { now: Date, keyRegistry: [{did,key_id,public_key_hex}], statusLists: { [listId]: Uint8Array } }
 */
export function verifyCredential(vc, context = {}) {
  const now = context.now ?? new Date()
  const issuer = issuerId(vc)
  const result = {
    id: vc.id ?? null,
    issuer,
    subject: vc.credentialSubject?.id ?? null,
    claim: vc.credentialSubject ? {
      skillId: vc.credentialSubject.skillId ?? null,
      level: vc.credentialSubject.level ?? null,
      score: vc.credentialSubject.score ?? null,
    } : null,
    signature: 'invalid',
    validity: 'unknown',
    status: 'unknown',
    reasons: [],
    // Why the result is pending, in the verification library's terms.
    pendingReasons: [],
    // The bits read, whatever the decision; and the earliest `validFrom` of
    // the lists they were read from, null when none was dated.
    revoked: false,
    suspended: false,
    statusValidFrom: null,
  }

  // 1. Issuer key: a did:key is its key, whatever the registry says; any
  // other DID method is looked up in the registry.
  let publicKey = null
  const registered = (context.keyRegistry ?? []).find((k) => k.did === issuer)
  if (registered && !String(issuer).startsWith('did:key:')) publicKey = Buffer.from(registered.public_key_hex, 'hex')
  else {
    try { publicKey = didKeyToPublicKey(issuer) } catch (e) {
      // Not self-resolving and no registry entry: the signature cannot be
      // judged either way. That is pending, not a forgery.
      result.signature = 'unverified: issuer key not available'
      result.reasons.push(`issuer: ${e.message}`)
      result.pendingReasons.push('issuer_key_missing')
    }
  }

  // 2-5. eddsa-jcs-2022: hashData = SHA-256(JCS(proof config)) || SHA-256(JCS(document)),
  // proofValue = multibase base58btc of Ed25519(hashData).
  const proof = vc.proof
  if (!proof || typeof proof !== 'object') result.reasons.push('credential has no proof')
  else if (proof.type !== 'DataIntegrityProof' || proof.cryptosuite !== 'eddsa-jcs-2022') {
    result.reasons.push(`unsupported proof: ${proof.type} / ${proof.cryptosuite ?? 'no cryptosuite'}`)
  } else if (proof.proofPurpose !== 'assertionMethod') result.reasons.push('proofPurpose is not assertionMethod')
  else if (typeof proof.verificationMethod !== 'string' || proof.verificationMethod.split('#')[0] !== issuer || !proof.verificationMethod.split('#')[1]) {
    result.reasons.push('verificationMethod is not controlled by the issuer')
  } else if (publicKey) {
    try {
      const document = structuredClone(vc); delete document.proof
      const config = { ...proof, '@context': vc['@context'] }; delete config.proofValue
      const hashData = Buffer.concat([
        createHash('sha256').update(Buffer.from(jcs(config), 'utf8')).digest(),
        createHash('sha256').update(Buffer.from(jcs(document), 'utf8')).digest(),
      ])
      if (typeof proof.proofValue !== 'string' || !proof.proofValue.startsWith('z')) throw new Error('proofValue is not multibase base58btc')
      const signature = base58Decode(proof.proofValue.slice(1))
      if (signature.length !== 64) throw new Error('proofValue is not a 64-byte Ed25519 signature')
      if (ed25519Verify(publicKey, hashData, signature)) result.signature = 'valid'
      else result.reasons.push('signature does not verify against the issuer key')
    } catch (e) { result.reasons.push(`signature: ${e.message}`) }
  }

  // 6. Validity window and subject binding.
  const from = vc.validFrom ? new Date(vc.validFrom) : null
  const until = vc.validUntil ? new Date(vc.validUntil) : null
  if (from && Number.isNaN(from.getTime())) result.reasons.push('validFrom is not a date')
  else if (from && now < from) { result.validity = 'not yet valid'; result.reasons.push('validFrom is in the future') }
  else if (until && now >= until) { result.validity = 'expired'; result.reasons.push(`expired at ${vc.validUntil}`) }
  else result.validity = until ? `valid until ${vc.validUntil}` : 'valid, no expiry'
  const subjectBound = typeof result.subject === 'string' && result.subject.startsWith('did:')
  if (!subjectBound) result.reasons.push('credentialSubject.id is not a DID, so the credential is not bound to a holder')

  // Bitstring Status Lists, if the bundle carries them: a revocation entry and
  // a suspension entry, each into its own list. Bit n = byte n/8, bit n%8 from
  // the most significant bit. A list not at hand is pending, never "clear".
  // A list is a bitstring already checked for this credential (fetched, or
  // supplied by the caller), or a bundle's signed documents under that id, of
  // which only one the credential's issuer signed for this purpose counts.
  const entries = statusEntries(vc).filter((e) => e.statusPurpose === 'revocation' || e.statusPurpose === 'suspension')
  if (!entries.length) result.status = 'no status list named'
  else {
    /** `{ bits, validFrom }` of the list that counts for `entry`, or null. */
    const listFor = (entry) => {
      const id = entry.statusListCredential
      const held = context.statusLists?.[id]
      if (held == null) return null
      if (!Array.isArray(held)) return { bits: held, validFrom: context.listInfo?.[id]?.validFrom ?? null }
      const counted = held.filter((l) => l.issuer === issuer && l.purpose === entry.statusPurpose)
      // Two good copies of one list: the later signing is the more current.
      return counted.reduce((best, l) => (!best || isOlder(best.validFrom, l.validFrom) ? l : best), null)
    }
    const read = (entry) => {
      const id = entry.statusListCredential
      const found = listFor(entry)
      const list = found?.bits
      // The status is as current as the oldest list it was read from.
      if (found?.validFrom && (!result.statusValidFrom || isOlder(found.validFrom, result.statusValidFrom))) {
        result.statusValidFrom = found.validFrom
      }
      const index = Number.parseInt(entry.statusListIndex, 10)
      const what = entry.statusPurpose === 'suspension' ? 'suspension list' : 'status list'
      const present = context.statusLists?.[id] != null || (context.rejectedListIds ?? []).includes(id)
      if (!list) {
        // The library's reasons: `*_unavailable` when a list was there but
        // does not count, `*_missing` when there was none.
        const reason = `${entry.statusPurpose === 'suspension' ? 'suspension' : 'status'}_list_${present ? 'unavailable' : 'missing'}`
        if (!result.pendingReasons.includes(reason)) result.pendingReasons.push(reason)
      }
      if (!list && present) return `pending: the bundle's ${what} is not one the issuer signed for this entry`
      if (!list) return isListUrl(id)
        ? `pending: ${what} not fetched (run without --offline, or export a bundle)`
        : `pending: ${what} not supplied (export a bundle to include it)`
      if (!Number.isInteger(index) || index < 0 || index >= list.length * 8) return 'invalid'
      return (list[index >> 3] >> (7 - (index & 7))) & 1 ? 'set' : 'clear'
    }
    const outcome = Object.fromEntries(entries.map((e) => [e.statusPurpose, read(e)]))
    result.revoked = outcome.revocation === 'set'
    result.suspended = outcome.suspension === 'set'
    const pending = Object.values(outcome).find((o) => o.startsWith('pending'))
    if (Object.values(outcome).includes('invalid')) { result.status = 'invalid status reference'; result.reasons.push('statusListIndex is out of range') }
    else if (outcome.revocation === 'set') result.status = 'revoked'
    else if (pending) result.status = pending
    else if (outcome.suspension === 'set') { result.status = 'suspended'; result.reasons.push('suspended by its issuer') }
    else result.status = 'active'
  }

  // 7. A coverage statement named by `relatedResource` must be the one the
  // integrity assertion names by digest. The digest is the address's last
  // part (URN, or a URL path ending `/coverage-statements/{digest}`), so this
  // needs no statement registry.
  const namedDigest = vc.integrity?.coverageStatementDigest ?? null
  const coverageMismatch = (Array.isArray(vc.relatedResource) ? vc.relatedResource : [])
    .map((r) => coverageStatementDigest(String(r?.id ?? '')))
    .some((d) => d !== null && d !== namedDigest)
  if (coverageMismatch) result.reasons.push('relatedResource names a coverage statement other than the integrity assertion’s')

  const rejected =
    result.signature === 'invalid' || !subjectBound || result.validity === 'expired' || result.validity === 'not yet valid'
    || result.status === 'revoked' || result.status === 'suspended' || result.status === 'invalid status reference'
    || coverageMismatch
  const pending = result.signature.startsWith('unverified') || result.status.startsWith('pending')
  result.decision = rejected ? 'reject' : pending ? 'pending' : 'accept'
  return result
}

/** The digest a coverage statement address embeds, or null if `id` is not one. */
export function coverageStatementDigest(id) {
  const urn = 'urn:alexandria:coverage-statement:'
  let digest = null
  if (id.startsWith(urn)) digest = id.slice(urn.length)
  else {
    const at = id.lastIndexOf('/coverage-statements/')
    if (at >= 0 && id.slice(0, at).includes('://')) digest = id.slice(at + '/coverage-statements/'.length)
  }
  return digest && !digest.includes('/') ? digest : null
}

/** `credentialStatus` as a list: VC 2.0 allows one entry or several. */
export function statusEntries(vc) {
  const status = vc?.credentialStatus
  return status == null ? [] : Array.isArray(status) ? status : [status]
}

/** Is this status list reference one a verifier can fetch? https, or http on loopback for development. */
export function isListUrl(reference) {
  if (typeof reference !== 'string') return false
  try {
    const url = new URL(reference)
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.hostname === '::1'
    return url.protocol === 'https:' || (url.protocol === 'http:' && loopback)
  } catch { return false }
}

/**
 * Fetch every URL-named status list the credentials reference, including one
 * a bundle already supplied: the bundle's copy is the list as of export, and
 * the host has any revocation made since. A fetched document counts only if it
 * is a `BitstringStatusListCredential` whose `id` is the URL fetched, whose
 * issuer is the credential's issuer, and whose signature verifies against that
 * issuer — anything else is somebody else's list and is left out, so the
 * credential reads as pending rather than wrongly active.
 *
 * When a copy was already supplied, the fetched list replaces it unless the
 * fetched one is older (`validFrom`): a host serving a stale list must not
 * undo a revocation the exported copy already shows. A failed fetch keeps the
 * copy and says so.
 * @param {object[]} credentials
 * @param {{ [listId]: Uint8Array }} statusLists already-known lists, extended or replaced in place
 * @param {{ fetch?: typeof fetch, keyRegistry?: object[], listInfo?: { [listId]: { source: 'bundle' | 'fetched', validFrom: string | null } } }} [options]
 *   `listInfo` records where each list came from; updated in place
 * @returns {Promise<string[]>} one line per list that could not be used
 */
export async function resolveStatusLists(credentials, statusLists, options = {}) {
  const doFetch = options.fetch ?? globalThis.fetch
  const listInfo = options.listInfo ?? {}
  const problems = []
  const wanted = new Map()
  for (const vc of credentials) {
    for (const reference of statusEntries(vc)) {
      if (isListUrl(reference.statusListCredential)) {
        wanted.set(reference.statusListCredential, { issuer: issuerId(vc), purpose: reference.statusPurpose })
      }
    }
  }
  for (const [url, { issuer, purpose }] of wanted) {
    try {
      const response = await doFetch(url, { headers: { accept: 'application/vc, application/json' }, redirect: 'error' })
      if (!response.ok) throw new Error(`${response.status}`)
      const text = await response.text()
      if (text.length > 1 << 20) throw new Error('response larger than 1 MiB')
      const listVc = JSON.parse(text)
      if (listVc.id !== url) throw new Error(`document id ${listVc.id} is not the URL fetched`)
      if (issuerId(listVc) !== issuer) throw new Error('list is not issued by the credential issuer')
      if (!(listVc.type ?? []).includes('BitstringStatusListCredential')) throw new Error('not a BitstringStatusListCredential')
      const subject = listVc.credentialSubject ?? {}
      if (subject.type !== 'BitstringStatusList') throw new Error('subject is not a BitstringStatusList')
      if (subject.statusPurpose !== purpose) throw new Error(`list purpose ${subject.statusPurpose} is not ${purpose}`)
      const checked = verifyCredential(listVc, { keyRegistry: options.keyRegistry ?? [] })
      if (checked.signature !== 'valid') throw new Error(`list signature: ${checked.reasons.join('; ') || checked.signature}`)
      const fetched = decodeEncodedList(subject.encodedList)
      const fetchedFrom = typeof listVc.validFrom === 'string' ? listVc.validFrom : null
      const copy = heldCopy(statusLists[url], listInfo[url], issuer, purpose)
      if (copy && isOlder(fetchedFrom, copy.validFrom)) {
        problems.push(`${url}: the host served a list from ${fetchedFrom}, older than the exported copy from ${copy.validFrom}; using the exported copy`)
        continue
      }
      statusLists[url] = fetched
      listInfo[url] = { source: 'fetched', validFrom: fetchedFrom }
    } catch (e) {
      problems.push(`${url}: ${e.message}${url in statusLists ? '; using the exported copy' : ''}`)
    }
  }
  return problems
}

/**
 * The copy already held for a list, as `{ validFrom }`, counting only what
 * could count for the credential: a bitstring already checked, or a bundle
 * document its issuer signed for this purpose. A document someone else signed
 * under the same id is not a copy, so its date cannot make the host's list
 * look older. Null when nothing counts.
 */
function heldCopy(held, info, issuer, purpose) {
  if (held == null) return null
  if (!Array.isArray(held)) return { validFrom: info?.validFrom ?? null }
  const counted = held.filter((l) => l.issuer === issuer && l.purpose === purpose)
  if (!counted.length) return null
  return { validFrom: counted.reduce((best, l) => (best === null || isOlder(best, l.validFrom) ? l.validFrom : best), null) }
}

/** Is `a` strictly earlier than `b`? Unknown dates are never older, so a list without one does not lose to a dated copy by default. */
function isOlder(a, b) {
  if (!a || !b) return false
  const ta = Date.parse(a), tb = Date.parse(b)
  return Number.isFinite(ta) && Number.isFinite(tb) && ta < tb
}

/** Where a credential's status list came from, for the report. */
export function describeListSource(listId, info) {
  if (!info) return ''
  if (info.source === 'fetched') return `  (list fetched from ${listId})`
  return `  (list from the exported bundle${info.validFrom ? `, as of ${info.validFrom}` : ''})`
}

/** `encodedList` → bitstring: multibase base64url (`u`) of GZIP bytes. */
export function decodeEncodedList(encoded) {
  if (typeof encoded !== 'string' || !encoded.startsWith('u')) throw new Error('encodedList is not multibase base64url')
  const compressed = Buffer.from(encoded.slice(1).replace(/-/g, '+').replace(/_/g, '/'), 'base64')
  return new Uint8Array(gunzipSync(compressed, { maxOutputLength: 1 << 20 }))
}

/**
 * A bundle's `BitstringStatusListCredential` document, if it is a status list
 * signed by its own issuer: `{ id, issuer, purpose, bits, validFrom }`.
 * Whether it counts for a credential is decided per credential, in
 * `verifyCredential`. Anything else is null.
 */
function signedList(listVc) {
  if (!listVc || typeof listVc !== 'object' || typeof listVc.id !== 'string') return null
  const subject = listVc.credentialSubject ?? {}
  if (!(Array.isArray(listVc.type) && listVc.type.includes('BitstringStatusListCredential'))) return null
  if (subject.type !== 'BitstringStatusList' || typeof subject.statusPurpose !== 'string') return null
  if (verifyCredential(listVc, { keyRegistry: [] }).signature !== 'valid') return null
  try {
    return {
      id: listVc.id,
      issuer: issuerId(listVc),
      purpose: subject.statusPurpose,
      bits: decodeEncodedList(subject.encodedList),
      validFrom: typeof listVc.validFrom === 'string' ? listVc.validFrom : null,
    }
  } catch { return null }
}

/**
 * Accept a bare credential, an array, or an exported bundle.
 *
 * A bundle comes from the person presenting it, so its status lists are
 * believed only as signed `BitstringStatusListCredential` documents, and a
 * document counts for a credential only when its proof verifies against its
 * issuer's did:key, its issuer is the credential's issuer, its `id` is the
 * list the credential's entry names, and its purpose is the entry's purpose.
 * `statusLists[id]` holds the documents that verify, for that per-credential
 * check; `rejectedListIds` names lists present only as documents that do not,
 * so a credential naming one is pending as unavailable rather than missing.
 * Unsigned `status_lists` rows (format 1.0) are never read.
 */
export function loadInput(json) {
  if (Array.isArray(json)) return { credentials: json, keyRegistry: [], statusLists: {}, listInfo: {}, rejectedListIds: [] }
  if (json && typeof json.format_version === 'string' && Array.isArray(json.credentials)) {
    const statusLists = {}
    const listInfo = {}
    const rejectedListIds = []
    // A `key_registry` field in an older bundle is ignored: issuer keys come
    // from the issuers' did:key identifiers.
    const keyRegistry = []
    for (const listVc of Array.isArray(json.status_list_credentials) ? json.status_list_credentials : []) {
      const list = signedList(listVc)
      if (!list) {
        if (typeof listVc?.id === 'string') rejectedListIds.push(listVc.id)
        continue
      }
      ;(statusLists[list.id] ??= []).push(list)
      // For a caller's report; the fetch path dates a copy per credential.
      if (!listInfo[list.id] || isOlder(listInfo[list.id].validFrom, list.validFrom)) {
        listInfo[list.id] = { source: 'bundle', validFrom: list.validFrom }
      }
    }
    return { credentials: json.credentials, keyRegistry, statusLists, listInfo, rejectedListIds }
  }
  if (json && json.proof) return { credentials: [json], keyRegistry: [], statusLists: {}, listInfo: {}, rejectedListIds: [] }
  throw new Error('input is not a credential, an array of credentials, or an alexandria-credential-bundle')
}

async function main(argv) {
  const file = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--at')
  if (!file) {
    console.error('usage: node verify-credential.mjs <credential-or-bundle.json> [--at <ISO time>] [--offline]')
    return 2
  }
  const atIndex = argv.indexOf('--at')
  const now = atIndex >= 0 ? new Date(argv[atIndex + 1]) : new Date()
  const input = loadInput(JSON.parse(readFileSync(file, 'utf8')))
  const { credentials, keyRegistry, statusLists, listInfo } = input
  if (!argv.includes('--offline')) {
    for (const problem of await resolveStatusLists(credentials, statusLists, { keyRegistry, listInfo })) console.error(`status list: ${problem}`)
  }
  let worst = 0
  for (const vc of credentials) {
    const r = verifyCredential(vc, { ...input, now })
    console.log(`\n${r.id ?? '(no id)'}`)
    console.log(`  issuer     ${r.issuer}`)
    console.log(`  subject    ${r.subject}`)
    if (r.claim) console.log(`  claim      ${r.claim.skillId}  level ${r.claim.level}  score ${r.claim.score}`)
    console.log(`  signature  ${r.signature}`)
    console.log(`  validity   ${r.validity}`)
    const listId = statusEntries(vc).find((e) => e.statusPurpose === 'revocation')?.statusListCredential
    const listRead = listId && statusLists[listId] && !r.status.startsWith('pending')
    // A bundle copy is dated by the documents that counted for this credential.
    const source = listInfo[listId]?.source === 'fetched' ? listInfo[listId] : { source: 'bundle', validFrom: r.statusValidFrom ?? null }
    console.log(`  status     ${r.status}${listRead ? describeListSource(listId, source) : ''}`)
    console.log(`  decision   ${r.decision.toUpperCase()}`)
    for (const reason of r.reasons) console.log(`             - ${reason}`)
    if (r.issuer) console.log(`  resolve    https://dev.uniresolver.io/#${r.issuer}  (third-party did:key resolver)`)
    worst = Math.max(worst, r.decision === 'accept' ? 0 : r.decision === 'pending' ? 1 : 3)
  }
  console.log(`\nChecked ${credentials.length} credential(s) at ${now.toISOString()} with node:crypto only.`)
  return worst
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  process.exitCode = await main(process.argv.slice(2))
}
