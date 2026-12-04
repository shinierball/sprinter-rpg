/**
 * Finding obstacles (core book pp. 189, 191, 192, 194, 196, 269): the pure rules the Search window, the search settle and
 * the passive reveals read. Concealment decides the degree a check must reach (p. 269); Detect Trap cannot see a magical
 * trap below Rank 5 (p. 189); Perception's penalties halve at fixed Ranks (p. 196); Investigation is quicker at Rank 10
 * (p. 194); Escape Plan reveals a passage its maker could not outdo (p. 191); Find Trap shows a trap as the crawler nears it
 * (p. 192). Nothing here reads a document.
 */
import { degreeRank } from '../../documents/session/roll-outcomes.mjs';
import { TRAP_TAGS } from '../tag-vocabulary.mjs';
import { TRAP_CONCEALMENT } from './obstacle-rules.mjs';

/** Tooling constant, not a rule: how far "This spot" reaches, one square, Find Trap's base range (p. 192). */
export const SEARCH_REACH_FEET = 5;
/** Tooling constant, not a rule: how far "The whole area" and the passive reveals of hidden doors reach. */
export const SEARCH_SCAN_FEET = 30;
/** Tooling constant, not a rule: a token's passive reveals run at most this often. */
export const PASSIVE_REVEAL_THROTTLE_MS = 1000;

/** Escape Plan reveals only for a crawler who owns it: the untrained stand-in at Rank 0 reveals nothing (p. 191). */
const ESCAPE_PLAN_MIN_RANK = 1;
/** Find Trap's approach reveal: from Rank 10 a trap within 10 feet, from Rank 15 within 15 feet (p. 192). */
const FIND_TRAP_APPROACH = Object.freeze([{ rank: 10, feet: 10 }, { rank: 15, feet: 15 }]);

const ID_SKILL_PREFIX = 'id.skill.';

const whole = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.trunc(Number(v)) : 0);

/**
 * The skill identifier a check's tag query names (`id.skill.<identifier>`), '' when it names none. Skills are found by identity
 * tag, never by name.
 * @param {{ query?: { any?: string[] } }} check an obstacle check definition
 * @returns {string}
 */
export function checkSkillIdentifier(check) {
  const tag = (check?.query?.any ?? []).find((t) => typeof t === 'string' && t.startsWith(ID_SKILL_PREFIX));
  return tag ? tag.slice(ID_SKILL_PREFIX.length) : '';
}

/**
 * The concealment id a set of tags names, or the registry's default when it names none (a missing tag reads as `off`).
 * @param {string[]} [tags]
 * @returns {string}
 */
export function concealmentIdOf(tags) {
  const list = Array.isArray(tags) ? tags : [];
  for (const def of Object.values(TRAP_CONCEALMENT)) if (list.includes(def.tag)) return def.id;
  return Object.values(TRAP_CONCEALMENT).find((def) => def.default)?.id ?? '';
}

/** Whether a set of tags carries a concealment tag at all (a plain chest in plain sight carries none). */
export function hasConcealmentTag(tags) {
  const list = Array.isArray(tags) ? tags : [];
  return Object.values(TRAP_CONCEALMENT).some((def) => list.includes(def.tag));
}

/** Whether a set of tags marks the trap or cache magical. */
export const isMagicalTags = (tags) => (Array.isArray(tags) ? tags : []).includes(TRAP_TAGS.magical);

/**
 * Whether a degree finds something of this concealment: it must reach the concealment's needed degree on the ladder, so an
 * Amazing Success or a Critical Success finds a Totally Hidden trap and a Standard Success finds the rest (p. 269).
 * @param {string} outcome a roll outcome id
 * @param {string} concealmentId a registered concealment id
 * @returns {boolean}
 */
export function meetsConcealment(outcome, concealmentId) {
  const def = TRAP_CONCEALMENT[concealmentId] ?? Object.values(TRAP_CONCEALMENT).find((d) => d.default);
  if (!def) return false;
  const reached = degreeRank(outcome);
  return reached >= 0 && reached >= degreeRank(def.needed);
}

/**
 * Whether a check can find a trap at all: a check with a `magicRank` (Detect Trap, Rank 5) cannot find a magical trap below
 * it; one without (Perception) can (p. 189).
 * @param {{ magicRank?: number|null }} check an obstacle check definition
 * @param {number} rank the finder's Modified Rank in the check's skill
 * @param {{ magical?: boolean }} [what]
 * @returns {boolean}
 */
export function canDetect(check, rank, { magical = false } = {}) {
  if (!magical) return true;
  const needs = check?.magicRank;
  return needs === null || needs === undefined ? true : whole(rank) >= needs;
}

/**
 * The Perception penalties the GM typed for an obstacle, halved at the Ranks the check names, rounding toward zero (p. 196:
 * Rank 5 halves clutter, Rank 10 the short window, Rank 15 the range). The light is never halved: the book names no Rank for it.
 * @param {{ light?: number, clutter?: number, window?: number, range?: number }} notice
 * @param {number} rank the finder's Modified Rank
 * @param {Record<string, number>|null} halving the Rank each penalty halves at (the check's `halving`); null means no halving
 * @returns {{ total: number, lines: { key: string, amount: number, halved: boolean }[] }}
 */
export function perceptionPenalty(notice, rank, halving) {
  const lines = [];
  const typedBy = { light: whole(notice?.light), clutter: whole(notice?.clutter), window: whole(notice?.window), range: whole(notice?.range) };
  for (const [key, typed] of Object.entries(typedBy)) {
    if (typed === 0) continue;
    const at = halving?.[key];
    const halved = at !== undefined && at !== null && whole(rank) >= at;
    lines.push({ key, amount: halved ? Math.trunc(typed / 2) : typed, halved });
  }
  return { total: lines.reduce((sum, line) => sum + line.amount, 0), lines };
}

/**
 * How many minutes a search takes: Investigation's 10 minutes, 5 from Rank 10 (p. 194); 0 for a check that takes no time of its own.
 * @param {{ minutes?: number, fastRank?: number|null, fastMinutes?: number|null }} check
 * @param {number} rank
 * @returns {number}
 */
export function checkMinutes(check, rank) {
  const base = whole(check?.minutes);
  const fastRank = check?.fastRank;
  if (fastRank !== null && fastRank !== undefined && check?.fastMinutes !== null && check?.fastMinutes !== undefined && whole(rank) >= fastRank) return whole(check.fastMinutes);
  return base;
}

/**
 * Whether Escape Plan reveals a hidden passage: not for a natural one, and not when its builder's Fabricate or Engineering
 * Ranks top the crawler's Escape Plan Rank (p. 191). The crawler must own the skill.
 * @param {number} rank the crawler's Modified Rank in Escape Plan (0 when not owned)
 * @param {{ craftRank?: number|null, natural?: boolean }} passage
 * @returns {boolean}
 */
export function passiveRevealMatches(rank, { craftRank = null, natural = false } = {}) {
  if (whole(rank) < ESCAPE_PLAN_MIN_RANK || natural === true) return false;
  return whole(craftRank) <= whole(rank);
}

/**
 * The distance at which Find Trap shows a trap as the crawler approaches: 0 below Rank 10, 10 feet at Rank 10, 15 at Rank 15 (p. 192).
 * @param {number} rank
 * @returns {number} feet
 */
export function findTrapApproachFeet(rank) {
  let feet = 0;
  for (const step of FIND_TRAP_APPROACH) if (whole(rank) >= step.rank) feet = step.feet;
  return feet;
}
