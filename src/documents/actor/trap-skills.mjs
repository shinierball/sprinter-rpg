/**
 * The trap Skills a crawler owns (core pp. 192-201, 258): who reads a trap's lines (any `skillGroup.trap` Skill) and who makes
 * traps (a Skill tagged both trap and crafting: Trap Engineer, Improvised Explosive Device). Found by tags, never by name, so a
 * homebrew Skill joins by carrying the tags (Principle 1). "Owned" means Modified Rank 1 or more, any Rank above that.
 */
import { ownedSkillsByQuery } from './skill-by-query.mjs';
import { TRAP_TAGS } from '../../data/tag-vocabulary.mjs';

/** Whether the actor owns a Skill of the trap group (finders and makers alike) at any Rank. False for no actor. */
export function readsTraps(actor) {
  return ownedSkillsByQuery(actor, TRAP_TAGS.readerSkillQuery).length > 0;
}

/**
 * The actor's best trap-making Skill (highest Rank first).
 * @param {object|null} actor
 * @returns {{ name: string, identifier: string, rank: number }|null} null when the actor owns none
 */
export function trapMakingSkillOf(actor) {
  const best = ownedSkillsByQuery(actor, TRAP_TAGS.makerSkillQuery)[0];
  if (!best) return null;
  return { name: String(best.item?.name ?? ''), identifier: String(best.item?.system?.identifier ?? ''), rank: best.rank };
}
