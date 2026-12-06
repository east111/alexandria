// node --test scripts/demo/verify-credential.test.mjs
//
// The standalone verifier must agree with the published vectors on every
// case it can judge from a document alone, and must say "pending", not
// "accept", when evidence it was not given would be needed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { createHash, generateKeyPairSync, sign as cryptoSign } from 'node:crypto'
import { createServer } from 'node:http'
import { decodeEncodedList, describeListSource, didKeyToPublicKey, isListUrl, jcs, loadInput, resolveStatusLists, verifyCredential } from './verify-credential.mjs'

const VECTORS = join(import.meta.dirname, '../../crates/alexandria-verify/tests/vectors')
const vector = (name) => JSON.parse(readFileSync(join(VECTORS, name), 'utf8'))

function contextOf(v) {
  const statusLists = {}
  for (const [id, hex] of Object.entries(v.store?.statusLists ?? {})) statusLists[id] = new Uint8Array(Buffer.from(hex, 'hex'))
  const keyRegistry = (v.store?.keyRegistry ?? []).map((k) => ({
    did: k.did, key_id: k.keyId, public_key_hex: k.publicKeyHex,
  }))
  return { now: new Date(v.verificationTime), keyRegistry, statusLists }
}

test('JCS sorts keys, keeps numbers in ES6 form and escapes strings', () => {
  assert.equal(jcs({ b: 1, a: [true, null, 'x"y'], c: { z: 0.5, y: 1e21 } }), '{"a":[true,null,"x\\"y"],"b":1,"c":{"y":1e+21,"z":0.5}}')
})

test('did:key resolves to a 32-byte Ed25519 key', () => {
  const key = didKeyToPublicKey('did:key:z6MkvwtuLDu19TcdGubq4U8c81JmgULwCSrdExbBCCZ6oVQT')
  assert.equal(key.length, 32)
  assert.throws(() => didKeyToPublicKey('did:web:example.com'))
})

test('agrees with every published vector on signature, expiry and revocation', () => {
  const files = readdirSync(VECTORS).filter((f) => /^\d\d-.*\.json$/.test(f))
  assert.ok(files.length >= 12)
  for (const file of files) {
    const v = vector(file)
    const r = verifyCredential(v.credential, contextOf(v))
    assert.equal(r.signature === 'valid', v.expect.validSignature, `${file}: signature`)
    assert.equal(r.validity === 'expired', v.expect.expired, `${file}: expiry`)
    assert.equal(r.status === 'revoked', v.expect.revoked, `${file}: revocation`)
    // Policy-only outcomes (allowed types, permissive expiry, suspension) are
    // the verifier's caller's business, and answer custody (the integrity
    // assertion and hosted attempt evidence) is not judged here yet; on
    // everything else the decision agrees.
    const policyOnly = file.startsWith('09-') || file.startsWith('10-')
    const custody = (v.expect.custodyDefects ?? []).length > 0
    if (!policyOnly && !custody) assert.equal(r.decision, v.expect.acceptanceDecision, `${file}: decision (${r.reasons.join('; ')})`)
  }
})

// A bundle comes from the person presenting it, so a status list in it counts
// only when the credential's issuer signed it for that entry. The bundle
// vectors are the authority; this verifier must reach the same result for
// every credential in each.
test('agrees with every bundle vector on each credential’s result', async (t) => {
  const BUNDLES = join(VECTORS, 'bundles')
  const files = readdirSync(BUNDLES).filter((f) => /^\d\d-.*\.json$/.test(f)).sort()
  assert.ok(files.length >= 10)
  for (const file of files) {
    await t.test(file, () => {
      const v = JSON.parse(readFileSync(join(BUNDLES, file), 'utf8'))
      const input = loadInput(v.bundle)
      const results = input.credentials.map((vc) => verifyCredential(vc, { ...input, now: new Date(v.verificationTime) }))
      assert.deepEqual(
        results.map((r) => ({
          credentialId: r.id, acceptanceDecision: r.decision, pendingReasons: r.pendingReasons,
          revoked: r.revoked, suspended: r.suspended, ...(r.statusValidFrom ? { statusValidFrom: r.statusValidFrom } : {}),
        })),
        v.expect,
        v.description,
      )
    })
  }
})

test('a one-byte change to the claim breaks the signature', () => {
  const v = vector('01-valid.json')
  const good = verifyCredential(v.credential, contextOf(v))
  assert.equal(good.decision, 'accept')
  const forged = structuredClone(v.credential)
  forged.credentialSubject.score = 1.0
  const bad = verifyCredential(forged, contextOf(v))
  assert.equal(bad.signature, 'invalid')
  assert.equal(bad.decision, 'reject')
})

test('an issuer whose key cannot be found is pending, not forged', () => {
  const v = vector('12-missing-issuer-key.json')
  const r = verifyCredential(v.credential, contextOf(v))
  assert.match(r.signature, /^unverified/)
  assert.equal(r.decision, 'pending')
  assert.deepEqual(r.pendingReasons, v.expect.pendingReasons)
})

test('a missing status list is pending, never accepted', () => {
  const v = vector('07-revoked.json')
  const withoutList = verifyCredential(v.credential, { now: new Date(v.verificationTime) })
  assert.equal(withoutList.signature, 'valid')
  assert.match(withoutList.status, /^pending/)
  assert.equal(withoutList.decision, 'pending')
})

test('decodes a Bitstring Status List encodedList and reads bits from the left', () => {
  const bits = Buffer.from('0040000000000000', 'hex')
  const encoded = 'u' + gzipSync(bits).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  assert.deepEqual(Buffer.from(decodeEncodedList(encoded)), bits)
  assert.throws(() => decodeEncodedList('zNope'))
})

test('reads the format 1.0 export shape, but never its unsigned status rows', () => {
  const v = vector('07-revoked.json')
  const bundle = {
    format_version: 'alexandria-credential-bundle/1.0',
    credentials: [v.credential, vector('01-valid.json').credential],
    key_registry: [],
    status_lists: [{ list_id: 'urn:uuid:status-list-1', issuer_did: v.credential.issuer, version: 1, status_purpose: 'revocation', bits_b64: Buffer.from('0040000000000000', 'hex').toString('base64'), bit_length: 64 }],
  }
  const input = loadInput(bundle)
  assert.equal(input.credentials.length, 2)
  const [revoked, fine] = input.credentials.map((c) => verifyCredential(c, { ...input, now: new Date(v.verificationTime) }))
  assert.match(revoked.status, /^pending: status list not supplied/)
  assert.equal(revoked.decision, 'pending')
  assert.equal(fine.decision, 'accept')
  assert.throws(() => loadInput({ hello: 'world' }))
})

test('recognises which status list references can be fetched', () => {
  assert.equal(isListUrl('https://cloud.example/status-lists/did:key:z6Mk/1'), true)
  assert.equal(isListUrl('http://127.0.0.1:8080/status-lists/did:key:z6Mk/1'), true)
  assert.equal(isListUrl('http://cloud.example/status-lists/did:key:z6Mk/1'), false)
  assert.equal(isListUrl('urn:alexandria:status-list:did:key:z6Mk:1'), false)
})

test('fetches a URL-named status list, checks it is the issuer’s, and reads the bit', async () => {
  // 07-revoked carries the signed list document in its store; serve it over
  // HTTP under a URL, and point the credential at that URL. The document's
  // own id must be the URL, so the stored one (a URN) is a stand-in that must
  // be rejected, and a fresh fixture is built from the bundle shape instead.
  const bundle = JSON.parse(readFileSync(join(import.meta.dirname, 'fixtures/status-list-bundle.json'), 'utf8'))
  const { credentials, keyRegistry, statusLists: offline } = loadInput(bundle)
  const listVcs = bundle.status_list_credentials
  const pathOf = (id) => new URL(id).pathname
  const served = new Map()
  const server = createServer((request, response) => {
    const document = served.get(request.url)
    if (!document) { response.writeHead(404); response.end('{}'); return }
    response.writeHead(200, { 'content-type': 'application/vc' })
    response.end(JSON.stringify(document))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${server.address().port}`
  try {
    // Rewrite both the credential reference and the list id to the live origin.
    const rebase = (s) => s.replace(bundle.origin, origin)
    for (const listVc of listVcs) {
      const live = structuredClone(listVc); live.id = rebase(live.id); live.credentialSubject.id = rebase(live.credentialSubject.id)
      served.set(pathOf(live.id), live)
    }
    const vcs = credentials.map((vc) => {
      const c = structuredClone(vc)
      for (const entry of c.credentialStatus) { entry.statusListCredential = rebase(entry.statusListCredential); entry.id = rebase(entry.id) }
      return c
    })
    assert.equal(Object.keys(offline).length, 2, 'the export carries both lists offline too; the fetch path below ignores them')

    // The rebased list documents were signed under their original ids, so
    // their signatures no longer verify: a list that is not what the issuer
    // signed is left out and the credential stays pending.
    const lists = {}
    let problems = await resolveStatusLists(vcs, lists)
    assert.equal(problems.length, 2)
    for (const problem of problems) assert.match(problem, /signature/)
    assert.match(verifyCredential(vcs[0], { keyRegistry, statusLists: lists }).status, /^pending/)

    // Serve the documents exactly as signed, at their own URLs.
    for (const listVc of listVcs) served.set(pathOf(listVc.id), listVc)
    const fetchAt = (url, init) => fetch(rebase(url), init)
    const lists2 = {}
    problems = await resolveStatusLists(credentials, lists2, { fetch: fetchAt })
    assert.deepEqual(problems, [])
    const results = credentials.map((vc) => verifyCredential(vc, { keyRegistry, statusLists: lists2 }))
    assert.deepEqual(results.map((r) => r.status), ['revoked', 'active'])
    assert.deepEqual(results.map((r) => r.decision), ['reject', 'accept'])

    // A list signed by somebody else for the same URL is refused.
    const forged = structuredClone(listVcs[0]); forged.issuer = credentials[1].credentialSubject.id
    served.set(pathOf(listVcs[0].id), forged)
    const lists3 = {}
    problems = await resolveStatusLists(credentials, lists3, { fetch: fetchAt })
    assert.equal(problems.length, 1)
    assert.match(problems[0], /not issued by the credential issuer/)

    // A missing list is a problem, not a silent pass.
    served.clear()
    const lists4 = {}
    problems = await resolveStatusLists(credentials, lists4, { fetch: fetchAt })
    assert.match(problems[0], /404/)
    assert.match(verifyCredential(credentials[0], { keyRegistry, statusLists: lists4 }).status, /not fetched/)
  } finally {
    server.close()
  }
})

// ---------- a test issuer, signing with node:crypto ----------
// Signed material the tests can vary: lists before and after a revocation,
// dated as each case needs. Signing is the verifier's check run forwards.
const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
function base58Encode(bytes) {
  let n = BigInt(`0x${Buffer.from(bytes).toString('hex') || '0'}`)
  let out = ''
  while (n > 0n) { out = ALPHABET[Number(n % 58n)] + out; n /= 58n }
  for (const b of bytes) { if (b === 0) out = '1' + out; else break }
  return out
}

function testIssuer() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32)
  const did = `did:key:z${base58Encode(Buffer.concat([Buffer.from([0xed, 0x01]), raw]))}`
  const sign = (document, created) => {
    const proof = {
      type: 'DataIntegrityProof', cryptosuite: 'eddsa-jcs-2022', proofPurpose: 'assertionMethod',
      verificationMethod: `${did}#${did.slice('did:key:'.length)}`, created,
    }
    const hashData = Buffer.concat([
      createHash('sha256').update(jcs({ ...proof, '@context': document['@context'] })).digest(),
      createHash('sha256').update(jcs(document)).digest(),
    ])
    return { ...document, proof: { ...proof, proofValue: `z${base58Encode(cryptoSign(null, hashData, privateKey))}` } }
  }
  const credential = (id, entries) => sign({
    '@context': ['https://www.w3.org/ns/credentials/v2'], id, type: ['VerifiableCredential', 'FormalCredential'],
    issuer: did, validFrom: '2026-01-01T00:00:00Z',
    credentialSubject: { id: did, skillId: 'skill_demo', level: 3, score: 0.9 },
    credentialStatus: entries.map(([purpose, list, index]) => ({
      id: `${list}#${index}`, type: 'BitstringStatusListEntry', statusPurpose: purpose, statusListIndex: String(index), statusListCredential: list,
    })),
  }, '2026-01-01T00:00:00Z')
  const list = (id, purpose, set, validFrom) => {
    const bits = Buffer.alloc(16384)
    for (const i of set) bits[i >> 3] |= 0x80 >> (i & 7)
    const encodedList = 'u' + gzipSync(bits).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    return sign({
      '@context': ['https://www.w3.org/ns/credentials/v2'], id, type: ['VerifiableCredential', 'BitstringStatusListCredential'],
      issuer: did, validFrom,
      credentialSubject: { id: `${id}#list`, type: 'BitstringStatusList', statusPurpose: purpose, encodedList },
    }, validFrom)
  }
  return { did, credential, list }
}

test('the test issuer signs what this verifier accepts', () => {
  const issuer = testIssuer()
  assert.equal(verifyCredential(issuer.credential('urn:uuid:signed', [])).decision, 'accept')
})

test('a bundle copy of a URL-named list is refreshed from the host, unless the host is older', async () => {
  // The demo path: export, revoke, verify the same export again. The export
  // carries the list as it was; the host has the revocation. The fetched list
  // must win, and the report must say which one was read.
  const origin = 'https://cloud.example'
  const issuer = testIssuer()
  const listId = `${origin}/status-lists/${issuer.did}/1`
  const suspensionId = `${origin}/status-lists/${issuer.did}/2`
  const revokedVc = issuer.credential('urn:uuid:revoked', [['revocation', listId, 0], ['suspension', suspensionId, 0]])
  const activeVc = issuer.credential('urn:uuid:active', [['revocation', listId, 1], ['suspension', suspensionId, 1]])
  const credentials = [revokedVc, activeVc]
  const EXPORTED = '2026-11-01T00:00:00Z'
  const REVOKED = '2026-11-16T00:00:00Z'
  const suspensionVc = issuer.list(suspensionId, 'suspension', [], EXPORTED)
  // The host's list after the revocation, and an export taken before it.
  const hostList = issuer.list(listId, 'revocation', [0], REVOKED)
  const exported = (revocationList) => loadInput({
    format_version: 'alexandria-credential-bundle/2.0', credentials, status_list_credentials: [revocationList, suspensionVc],
  })
  const beforeRevocation = () => exported(issuer.list(listId, 'revocation', [], EXPORTED))

  const served = new Map()
  const server = createServer((request, response) => {
    const document = served.get(request.url)
    if (!document) { response.writeHead(404); response.end('{}'); return }
    response.writeHead(200, { 'content-type': 'application/vc' })
    response.end(JSON.stringify(document))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const local = `http://127.0.0.1:${server.address().port}`
  const fetchAt = (url, init) => fetch(url.replace(origin, local), init)
  const serve = (...vcs) => { for (const vc of vcs) served.set(new URL(vc.id).pathname, vc) }
  try {
    serve(hostList, suspensionVc)

    // Offline, the export's copy is all there is, and the report says so.
    let input = beforeRevocation()
    assert.equal(verifyCredential(revokedVc, input).status, 'active')
    assert.equal(describeListSource(listId, input.listInfo[listId]), `  (list from the exported bundle, as of ${EXPORTED})`)

    // Online, the host's list replaces the copy and the revocation shows.
    input = beforeRevocation()
    let problems = await resolveStatusLists(credentials, input.statusLists, { fetch: fetchAt, keyRegistry: input.keyRegistry, listInfo: input.listInfo })
    assert.deepEqual(problems, [])
    assert.equal(verifyCredential(revokedVc, input).status, 'revoked')
    assert.equal(verifyCredential(activeVc, input).status, 'active')
    assert.deepEqual(input.listInfo[listId], { source: 'fetched', validFrom: REVOKED })
    assert.equal(describeListSource(listId, input.listInfo[listId]), `  (list fetched from ${listId})`)

    // A host that cannot answer leaves the copy in place, and says so.
    served.clear()
    input = beforeRevocation()
    problems = await resolveStatusLists(credentials, input.statusLists, { fetch: fetchAt, keyRegistry: input.keyRegistry, listInfo: input.listInfo })
    assert.equal(problems.length, 2)
    assert.match(problems[0], /404; using the exported copy/)
    assert.equal(verifyCredential(revokedVc, input).status, 'active')
    assert.equal(input.listInfo[listId].source, 'bundle')

    // A host serving a list older than the copy must not undo what the copy
    // shows: the copy here is signed after the served list and is kept.
    serve(issuer.list(listId, 'revocation', [0], EXPORTED), suspensionVc)
    const LATER = '2026-12-01T00:00:00Z'
    input = exported(issuer.list(listId, 'revocation', [], LATER))
    problems = await resolveStatusLists(credentials, input.statusLists, { fetch: fetchAt, keyRegistry: input.keyRegistry, listInfo: input.listInfo })
    assert.equal(problems.length, 1)
    assert.match(problems[0], /older than the exported copy/)
    assert.equal(verifyCredential(revokedVc, input).status, 'active')
    assert.equal(describeListSource(listId, input.listInfo[listId]), `  (list from the exported bundle, as of ${LATER})`)
  } finally {
    server.close()
  }
})

test('a decoy list under the issuer’s id cannot make the host’s newer list look older', async () => {
  // The presenter signs a document of their own under the issuer's list id,
  // dated far ahead. It never counts for the credential, so it must not set
  // the date the host's revoked list is compared with either.
  const origin = 'https://cloud.example'
  const issuer = testIssuer()
  const presenter = testIssuer()
  const listId = `${origin}/status-lists/${issuer.did}/1`
  const revokedVc = issuer.credential('urn:uuid:revoked', [['revocation', listId, 0]])
  const input = loadInput({
    format_version: 'alexandria-credential-bundle/2.0',
    credentials: [revokedVc],
    status_list_credentials: [
      issuer.list(listId, 'revocation', [], '2026-11-01T00:00:00Z'),
      presenter.list(listId, 'revocation', [], '2099-01-01T00:00:00Z'),
    ],
  })
  const hostList = issuer.list(listId, 'revocation', [0], '2026-11-16T00:00:00Z')
  const fetchHost = async () => new Response(JSON.stringify(hostList), { status: 200 })
  const problems = await resolveStatusLists([revokedVc], input.statusLists, { fetch: fetchHost, keyRegistry: input.keyRegistry, listInfo: input.listInfo })
  assert.deepEqual(problems, [])
  assert.equal(verifyCredential(revokedVc, input).status, 'revoked')
})
