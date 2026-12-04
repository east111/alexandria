// A sponsor role's integrity minimums and pass mark as the policy form holds
// them, and as the issuance policy stores them. Empty means no minimum, and
// the default pass mark.
import type { IssuancePolicy, ProbePolicy, TrustProfile, VerificationRung } from '@/types'

export const TRUST_PROFILES: TrustProfile[] = ['core', 'attested', 'camera', 'full']
export const VERIFICATION_RUNGS: VerificationRung[] = ['process', 'probed', 'consistent', 'live']
export const PROBE_POLICIES: Exclude<ProbePolicy, 'none'>[] = ['reseed', 'authored', 'plugin', 'llm']

export interface RoleIntegrityChoice {
  min_trust_profile: TrustProfile | ''
  min_verification_rung: VerificationRung | ''
  probe_policy: ProbePolicy | ''
  /** The saved model connection that writes `llm` follow-ups; empty otherwise. */
  probe_connection_id: string
}

type IntegrityPolicyFields = Pick<IssuancePolicy, 'min_trust_profile' | 'min_verification_rung' | 'probe_policy' | 'probe_connection_id'>

/** A form with no minimums and no follow-ups. */
export function noIntegrityMinimums(): RoleIntegrityChoice {
  return { min_trust_profile: '', min_verification_rung: '', probe_policy: '', probe_connection_id: '' }
}

/** False while `llm` follow-ups are chosen without a model connection to write them. */
export function integrityChoiceReady(choice: RoleIntegrityChoice): boolean {
  return choice.probe_policy !== 'llm' || choice.probe_connection_id !== ''
}

/** The issuance policy fields for `choice`, leaving out what is unset. */
export function integrityPolicyFields(choice: RoleIntegrityChoice): IntegrityPolicyFields {
  const fields: IntegrityPolicyFields = {}
  if (choice.min_trust_profile) fields.min_trust_profile = choice.min_trust_profile
  if (choice.min_verification_rung) fields.min_verification_rung = choice.min_verification_rung
  if (choice.probe_policy) fields.probe_policy = choice.probe_policy
  if (choice.probe_policy === 'llm' && choice.probe_connection_id) fields.probe_connection_id = choice.probe_connection_id
  return fields
}

/** The pass mark a policy without one is judged at. */
export const DEFAULT_PASS_MARK = 0.7

/** A pass mark as the form holds it: a percentage from 0 to 100, as text. */
export type PassMarkEntry = { valid: true; pass_mark?: number } | { valid: false }

/** The `pass_mark` for a percentage typed into the form. Empty saves none
 *  (the default applies); anything outside 0 to 100 is not valid. */
export function passMarkFromPercent(text: string): PassMarkEntry {
  const trimmed = text.trim()
  if (trimmed === '') return { valid: true }
  const percent = Number(trimmed)
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return { valid: false }
  return { valid: true, pass_mark: percent / 100 }
}

/** A policy's pass mark as a percentage to a tenth, the default when unset. */
export function passMarkPercent(passMark: number | null | undefined): number {
  const fraction = typeof passMark === 'number' ? passMark : DEFAULT_PASS_MARK
  return Math.round(fraction * 1000) / 10
}
