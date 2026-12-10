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

/**
 * Who the author signs a trap as (Question 4652 (a)): the crawler's name and Int modifier, the two fields the find rule reads
 * (`system.trap.maker`, `obstacleDifficultySpec`: a whole `maker.intMod` makes the find Difficulty an Int-Opposed check, p. 268).
 * The modifier is the crawler's derived Int modifier (`system.abilities.int.mod`), as every other Int-Opposed rule reads it.
 * @param {object|null} actor
 * @returns {{ name: string, intMod: number }|null} null with no actor
 */
export function trapMakerOf(actor) {
  if (!actor) return null;
  return { name: String(actor.name ?? ''), intMod: Math.trunc(Number(actor.system?.abilities?.int?.mod)) || 0 };
}

/**
 * The Rank of every trap-making Skill the actor owns, by Skill identifier (Question 4827 (a)): what the trap strip compares a
 * Rank setting against (Trap Engineer 15 for a Splash, p. 201; Improvised Explosive Device 10 for a d10, p. 193). A Skill the
 * actor does not own is not listed.
 * @param {object|null} actor
 * @returns {Record<string, number>}
 */
export function trapSkillRanks(actor) {
  const ranks = {};
  for (const { item, rank } of ownedSkillsByQuery(actor, TRAP_TAGS.makerSkillQuery)) {
    const id = String(item?.system?.identifier ?? '');
    if (id) ranks[id] = rank;
  }
  return ranks;
}
