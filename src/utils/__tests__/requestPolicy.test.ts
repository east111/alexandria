import { describe, expect, it } from 'vitest'
import { floorNeedsDevice, floorReach, policyRequirements } from '../requestPolicy'

describe('request policy requirements', () => {
  it('lists what is set, in the order the shared rule judges it', () => {
    expect(policyRequirements({
      probe_policy: 'authored', min_verification_rung: 'probed', min_trust_profile: 'camera',
      required_assurance_level: 'device_attested', max_warning: 3, max_critical: 0, min_integrity: 0.755,
      require_clean: true, required_answer_custody: 'issuer', pass_mark: 0.85,
    })).toEqual([
      { kind: 'custody', custody: 'issuer' },
      { kind: 'passMark', percent: 85 },
      { kind: 'clean' },
      { kind: 'minIntegrity', percent: 76 },
      { kind: 'maxCritical', count: 0 },
      { kind: 'maxWarning', count: 3 },
      { kind: 'assurance', level: 'device_attested' },
      { kind: 'floor', profile: 'camera' },
      { kind: 'rung', rung: 'probed' },
      { kind: 'probes', policy: 'authored' },
    ])
  })

  it('leaves out what asks for nothing, but always lists the pass mark', () => {
    const passMark = { kind: 'passMark', percent: 70 }
    expect(policyRequirements({})).toEqual([passMark])
    // Device custody is what every credential from an app already has.
    expect(policyRequirements({ required_answer_custody: 'device' })).toEqual([passMark])
    expect(policyRequirements({
      require_clean: false, min_integrity: null, min_trust_profile: 'core', min_verification_rung: 'none', probe_policy: 'none',
      pass_mark: null,
    })).toEqual([passMark])
  })

  it('lists the pass mark set, to a tenth of a percent', () => {
    expect(policyRequirements({ pass_mark: 0 })).toEqual([{ kind: 'passMark', percent: 0 }])
    expect(policyRequirements({ pass_mark: 1 })).toEqual([{ kind: 'passMark', percent: 100 }])
    expect(policyRequirements({ pass_mark: 0.725 })).toEqual([{ kind: 'passMark', percent: 72.5 }])
  })
})

describe('floor reach', () => {
  const known = { platform_attestation: false, companion_phone: false, android_attestation: false, verified_device: false }

  it('names a missing camera and missing attestation only when known', () => {
    expect(floorReach('full', { camera: false, support: known })).toEqual({ blockers: ['no_camera', 'no_attestation'] })
    expect(floorReach('full', { camera: null, support: null })).toEqual({ blockers: [] })
    expect(floorReach('camera', { camera: true, support: known })).toEqual({ blockers: [] })
  })

  it('does not count a paired phone towards the attestation of the device the attempt runs on', () => {
    expect(floorReach('attested', { camera: false, support: { platform_attestation: false, companion_phone: true, android_attestation: false, verified_device: false } }))
      .toEqual({ blockers: ['no_attestation'] })
    expect(floorReach('attested', { camera: false, support: { platform_attestation: true, companion_phone: false, android_attestation: false, verified_device: true } }))
      .toEqual({ blockers: [] })
  })

  it('asks about the device only for a floor beyond core', () => {
    expect(floorNeedsDevice(null)).toBe(false)
    expect(floorNeedsDevice('core')).toBe(false)
    expect(floorNeedsDevice('attested')).toBe(true)
    expect(floorNeedsDevice('camera')).toBe(true)
  })
})
