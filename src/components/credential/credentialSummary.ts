import { extractRoleClaim, extractSkillClaim, type VerifiableCredential } from '@/types'

/**
 * A credential's one-line name, as the credentials views word it: the skill,
 * level and score of a skill claim, the role and scope of a role claim, or
 * `fallback` for anything else. `skillName` turns a skill id into its name
 * where the caller knows it.
 */
export function credentialSummary(
  c: VerifiableCredential,
  fallback: string,
  skillName: (id: string) => string = (id) => id,
): string {
  const skill = extractSkillClaim(c.credentialSubject)
  if (skill) return `${skillName(skill.skillId)} · L${skill.level} · ${(skill.score * 100).toFixed(0)}%`
  const role = extractRoleClaim(c.credentialSubject)
  if (role) return role.role + (role.scope ? ` · ${role.scope}` : '')
  return fallback
}
