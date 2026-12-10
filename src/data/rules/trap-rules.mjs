/**
 * Traps (core book pp. 192, 269): what a trap lands for each degree of the avoid check, who springs it, and how long Find
 * Trap warns. Pure; the springing code (`documents/obstacle/trap-spring.mjs`) calls it.
 */
import { COG_ROLL_OUTCOMES } from '../../documents/session/roll-outcomes.mjs';

/** The Region behaviour type of a placed trap (`system.json` `RegionBehavior.trap`). */
export const TRAP_BEHAVIOR_TYPE = 'trap';
/** The Region behavior type of a cache (a chest, vault or hidden spot). */
export const CACHE_BEHAVIOR_TYPE = 'cache';

/** Core's Teleport Token Region behaviour: a teleport trap is this beside a trap behaviour in one Region. */
export const TELEPORT_BEHAVIOR_TYPE = 'teleportToken';

/** The squares a dropped trap covers: one (tooling, not a rule). */
export const TRAP_DROP_SQUARES = 1;

/**
 * Region events reach every client, and a token may re-enter while it animates, so one token springs one trap once per this
 * many milliseconds (tooling, not a rule).
 */
export const TRAP_SPRING_WINDOW_MS = 2000;

/** The die of a trap's damage when its dice line is blank: one d6 per Floor number (p. 269). */
export const TRAP_DEFAULT_DIE_FACES = 6;

/**
 * What a Rank of a trap-making Skill lets a trap do (10.60 section 6.2.3): each setting names the Skills that allow it, by
 * identifier (a homebrew Skill is not named here), the Rank each takes and the core book page. Trap Engineer (p. 201): Rank 10 sets a
 * trap to spring for one chosen creature, Rank 15 adds 5 ft of Splash. Improvised Explosive Device (p. 193): Rank 10 gives d10s
 * instead of d6s, Rank 15 sets a device to spring for one chosen creature. The bench shows what a crawler's Ranks allow; nothing is
 * blocked (Directive 2).
 */
export const TRAP_RANK_SETTINGS = Object.freeze({
  splash: Object.freeze({ feet: 5, skills: Object.freeze([Object.freeze({ identifier: 'trap-engineer', rank: 15, page: 201 })]) }),
  targeted: Object.freeze({
    skills: Object.freeze([
      Object.freeze({ identifier: 'trap-engineer', rank: 10, page: 201 }),
      Object.freeze({ identifier: 'improvised-explosive-device', rank: 15, page: 193 })
    ])
  }),
  d10: Object.freeze({ faces: 10, skills: Object.freeze([Object.freeze({ identifier: 'improvised-explosive-device', rank: 10, page: 193 })]) })
});

/** The damage type of a trap that names none: the book gives traps no type (p. 269), so the fall's Bludgeoning stands in. */
const TRAP_DEFAULT_DAMAGE_TYPE = 'Bludgeoning';

/** Find Trap's HUD flags a trap this many seconds before it springs, and this many from Rank 5 (p. 192). */
const FIND_TRAP_WARNING = Object.freeze({ seconds: 1, fastSeconds: 5, fastRank: 5 });

/** The Actor types whose tokens spring a trap on their own (Question 1865 (a)). */
const SPRINGING_ACTOR_TYPES = Object.freeze(['crawler', 'pet', 'mercenary', 'mount_vehicle']);

const asList = (v) => (Array.isArray(v) ? v.filter((s) => typeof s === 'string' && s.trim()) : []);
const wholeFloor = (v) => Math.max(0, Math.trunc(Number(v)) || 0);

/** The faces of the die a blank `dice` line rolls: the whole `dieFaces` when it is 2 or more, else the default d6. */
const dieFacesOf = (value) => {
  const faces = Math.trunc(Number(value));
  return Number.isFinite(faces) && faces >= 2 ? faces : TRAP_DEFAULT_DIE_FACES;
};

/**
 * What a trap lands for the degree of the avoid check (p. 269: damage is Floor d6 unless the author says otherwise).
 * Blank `dice` is `<floor>d<dieFaces>` (a d6 by default, a d10 for Improvised Explosive Device Rank 10, p. 193); `'0'` is no damage line. A Success lands only its own rows (none by default); a Fail or Near
 * Miss lands the damage and the Fail debuffs; a Major Fail adds the Major Fail debuffs; a Critical Fail (a Natural 1) adds the
 * Critical Fail debuffs instead.
 * @param {{ dice?: string, dieFaces?: number, damageType?: string, onSuccess?: string[], onFail?: string[], onMajorFail?: string[], onCriticalFail?: string[] }} effects
 * @param {string} outcome a `COG_ROLL_OUTCOMES` id
 * @param {{ floor?: number }} [options]
 * @returns {{ dice: string, damageType: string, debuffs: string[] }} `dice` is '' for no damage
 */
export function trapEffectsFor(effects, outcome, { floor = 0 } = {}) {
  const fx = effects ?? {};
  const succeeded = [COG_ROLL_OUTCOMES.SUCCESS, COG_ROLL_OUTCOMES.AMAZING_SUCCESS, COG_ROLL_OUTCOMES.CRITICAL_SUCCESS].includes(outcome);
  if (succeeded) return { dice: '', damageType: '', debuffs: asList(fx.onSuccess) };
  const typed = typeof fx.dice === 'string' ? fx.dice.trim() : '';
  const dice = typed === '0' ? '' : (typed || `${wholeFloor(floor)}d${dieFacesOf(fx.dieFaces)}`);
  const debuffs = asList(fx.onFail);
  if (outcome === COG_ROLL_OUTCOMES.MAJOR_FAILURE) debuffs.push(...asList(fx.onMajorFail));
  if (outcome === COG_ROLL_OUTCOMES.CRITICAL_FAILURE) debuffs.push(...asList(fx.onCriticalFail));
  const type = typeof fx.damageType === 'string' ? fx.damageType.trim() : '';
  return { dice, damageType: dice ? (type || TRAP_DEFAULT_DAMAGE_TYPE) : '', debuffs: [...new Set(debuffs)] };
}

/**
 * Whether a creature springs a trap (Question 1865 (a)): the player's side always, a Mob or NPC only when the placement
 * says so, a marker never, and a trap that names one creature springs for that creature alone.
 * @param {string} actorType the token's actor type
 * @param {{ springsOnMobs?: boolean, onlyTarget?: string }} behavior the trap behaviour's system data
 * @param {{ actorUuid?: string, isMarker?: boolean }} [options]
 * @returns {boolean}
 */
export function springsFor(actorType, behavior, { actorUuid = '', isMarker = false } = {}) {
  if (isMarker || actorType === 'marker' || !actorType) return false;
  const only = typeof behavior?.onlyTarget === 'string' ? behavior.onlyTarget.trim() : '';
  if (only) return only === actorUuid;
  if (SPRINGING_ACTOR_TYPES.includes(actorType)) return true;
  return behavior?.springsOnMobs === true;
}

/**
 * Seconds Find Trap's HUD flags a trap before it springs (p. 192): 0 without the skill, 1 below Rank 5, 5 from Rank 5.
 * @param {number|null} rank the Find Trap Modified Rank; null or 0 when the actor does not own it
 * @returns {number}
 */
export function findTrapWarningSeconds(rank) {
  const r = Number(rank) || 0;
  if (r <= 0) return 0;
  return r >= FIND_TRAP_WARNING.fastRank ? FIND_TRAP_WARNING.fastSeconds : FIND_TRAP_WARNING.seconds;
}
