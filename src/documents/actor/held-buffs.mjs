import { actingRank } from '../../utils/skill/rank-source.mjs';
import { isBuffSuppressed } from '../../utils/effects/dispel.mjs';
import { resolveBuff } from './actor-conditions.mjs';

/**
 * The buffs the actor's held Skills keep applied: for each owned Skill, and each Skill a grant lends
 * (`system.grantedSkillSources`), with a non-empty `system.persistentBuffs`, the resolved buff as an entry at the Skill's
 * acting Rank (id `skill-<skillId>-<buffId>`, `sourceSkillId`, `sourceSkillName`). Nothing is stored; a dispelled or paused
 * buff is dropped. A separate source from `getActiveBuffs()`, which it never reads (a lent Skill is built from that).
 * Only the buff heal stages read it: a kept buff's other rows are not in force.
 * @param {Actor} actor
 * @returns {object[]}
 */
export function heldSkillBuffs(actor) {
  const skills = [];
  for (const item of Array.from(actor?.items ?? [])) if (item?.type === 'skill') skills.push(item);
  const lent = actor?.system?.grantedSkillSources;
  if (Array.isArray(lent)) skills.push(...lent);
  const out = [];
  for (const skill of skills) {
    const keys = skill.system?.persistentBuffs;
    if (!Array.isArray(keys) || !keys.length) continue;
    const skillId = skill.id || skill._id;
    const rank = actingRank(skill);
    for (const key of keys) {
      const resolved = resolveBuff(actor, key);
      if (!resolved) continue;
      const entry = {
        ...resolved,
        id: `skill-${skillId}-${resolved.id || key}`,
        system: { ...resolved.system, rank },
        sourceSkillId: skillId,
        sourceSkillName: skill.name
      };
      if (!isBuffSuppressed(actor, entry)) out.push(entry);
    }
  }
  return out;
}
