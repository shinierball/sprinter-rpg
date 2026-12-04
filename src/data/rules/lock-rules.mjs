/**
 * The rules of a lock on a door (core book pp. 59, 195): what Difficulty picking and bashing it have, whether the picker
 * needs tools, and how long a pick takes. Pure functions over the lock tier registry; the card's settle and the prompt call them.
 *
 * - Pick (p. 195): Unopposed, `10 + 2 × Floor` (p. 268), or the Difficulty the GM typed (the GM may raise it for a more
 *   complex lock), or Int-Opposed against a named maker (`10 + maker Int Mod + Floor`).
 * - Bash: the book has only p. 59's Strength Stat Check to force a stuck door, `10 + Floor`.
 * - Each attempt takes the Floor number in minutes; Rank 10 halves it. Rank 5 makes no noise and Rank 10 may re-key the lock.
 */
import { LOCK_TIERS, obstacleDifficultySpec } from './obstacle-rules.mjs';
import { difficultyFor } from '../../utils/roll/check-difficulty.mjs';
import { checkSkillIdentifier } from './detect-rules.mjs';
import { SECONDS_PER_MINUTE } from '../../utils/time/day-clock.mjs';

/** The tag query that finds the Lockpicking skill (never by name), and the skill's identifier read from it. */
export const LOCKPICKING_QUERY = Object.freeze({ any: ['id.skill.lockpicking'] });
export const LOCKPICKING_IDENTIFIER = checkSkillIdentifier({ query: LOCKPICKING_QUERY });

/** Lockpicking Ranks (p. 195): from this Rank the pick makes no noise and leaves no trace. */
export const LOCKPICK_SILENT_RANK = 5;
/** From this Rank a pick takes half the time. */
const LOCKPICK_HALF_TIME_RANK = 10;
/** From this Rank the picker may alter the lock so its key no longer works. */
export const LOCKPICK_REKEY_RANK = 10;

const DEFAULT_TIER = 'standard';

/**
 * The tier registry entry a lock names by its tag (`lock.tier.<id>`); the `standard` tier for a tag nobody registered.
 * @param {{ tier?: string }|null} lock
 */
export function lockTierOf(lock) {
  const tag = String(lock?.tier ?? '');
  return Object.values(LOCK_TIERS).find((def) => def.tag === tag) ?? LOCK_TIERS[DEFAULT_TIER] ?? null;
}

/** A spec shifted by a tier's number: a shift of 0 leaves it alone, else it becomes a typed value at the roll's Floor. */
function shifted(spec, shift, floor) {
  if (!shift) return spec;
  const base = difficultyFor(spec, { floor });
  return base ? { mode: 'typed', value: base.value + shift } : spec;
}

/**
 * The `difficultyFor` spec for picking a lock: the lock's typed Difficulty, else Int-Opposed against its maker, else
 * Unopposed (p. 195), plus the tier's `dcShift` (0 in the core tiers).
 * @param {{ dc?: number|null, maker?: object }} lock
 * @param {{ dcShift?: number }|null} tier
 * @param {{ floor?: number }} [ctx]
 */
export function lockDifficultySpec(lock, tier, { floor = 0 } = {}) {
  return shifted(obstacleDifficultySpec(lock, { mode: 'unopposed' }), tier?.dcShift ?? 0, floor);
}

/**
 * The spec for bashing a lock: a Strength Stat Check, `10 + Floor` (p. 59), plus the tier's `bashShift` (0 in the core tiers).
 * A lock's typed Difficulty is the pick's and does not apply here.
 * @param {{ bashShift?: number }|null} tier
 * @param {{ floor?: number }} [ctx]
 */
export function bashDifficultySpec(tier, { floor = 0 } = {}) {
  return shifted({ mode: 'stat' }, tier?.bashShift ?? 0, floor);
}

/**
 * How long one pick takes in seconds: the Floor number in minutes (p. 195), halved from Rank 10.
 * @param {number} floor
 * @param {number} rank the picker's Modified Rank in Lockpicking
 */
export function lockpickSeconds(floor, rank) {
  const seconds = Math.max(0, Math.trunc(Number(floor)) || 0) * SECONDS_PER_MINUTE;
  return Number(rank) >= LOCKPICK_HALF_TIME_RANK ? Math.floor(seconds / 2) : seconds;
}

/**
 * Whether picking this lock without tools is a Disadvantage: always, unless the tier waives tools (a crude lock) or the picker
 * holds the proper tools. (Rank 15 lifting it is the Lockpicking skill's own row.)
 * @param {{ toolsWaived?: boolean }|null} tier
 * @param {boolean} hasTools
 */
export function needsLockpicks(tier, hasTools) {
  return !(tier?.toolsWaived === true || hasTools === true);
}
