/**
 * The 7-Tier Roll Outcome Definitions for Sprinter RPG
 */
import { firstScalar } from '../../utils/first-scalar.mjs';

export const COG_ROLL_OUTCOMES = Object.freeze({
  CRITICAL_FAILURE: 'critical_failure',
  MAJOR_FAILURE: 'major_failure',
  FAILURE: 'failure',
  NEAR_MISS: 'near_miss',
  SUCCESS: 'success',
  AMAZING_SUCCESS: 'amazing_success',
  CRITICAL_SUCCESS: 'critical_success',
  PENDING: 'pending'
});

export const COG_OUTCOME_CONFIG = Object.freeze({
  critical_failure: { label: 'Critical Failure', badge: 'CRIT FAIL', class: 'outcome-crit-fail', color: 'var(--cog-accent-strong-fill)' },
  major_failure:    { label: 'Major Failure',    badge: 'MAJOR FAIL', class: 'outcome-major-fail', color: 'var(--cog-accent-fill)' },
  failure:          { label: 'Failure',          badge: 'FAILURE', class: 'outcome-fail', color: 'var(--cog-warning-fill)' },
  near_miss:        { label: 'Near Miss',        badge: 'NEAR MISS', class: 'outcome-near-miss', color: 'var(--cog-gold-fill)' },
  success:          { label: 'Success',          badge: 'SUCCESS', class: 'outcome-success', color: 'var(--cog-success-fill)' },
  amazing_success:   { label: 'Amazing Success',  badge: 'AMAZING SUCCESS', class: 'outcome-amazing-success', color: 'var(--cog-magic-fill)' },
  critical_success: { label: 'Critical Success', badge: 'CRIT SUCCESS', class: 'outcome-crit-success', color: 'var(--cog-gold-fill)' },
  pending:          { label: 'Pending DC',       badge: 'PENDING DC', class: 'outcome-pending', color: 'var(--cog-neutral-fill)' }
});

/** The d20 faces that are a Natural 1 and a Natural 20. */
export const NATURAL_ONE = 1;
export const NATURAL_TWENTY = 20;

/** The default Critical Fail / Critical Hit range: a Natural 1 fails, a Natural 20 hits. */
const DEFAULT_NATURALS = Object.freeze({ failMax: NATURAL_ONE, hitMin: NATURAL_TWENTY });

function wholeNumber(raw) {
  const v = firstScalar(raw, null);
  if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
}

/**
 * A Critical Fail / Critical Hit range read defensively: faces 1..failMax fail (1-19), hitMin..20 hit (2-20, a smaller one is unusable); where the two
 * overlap the Critical Fail keeps the shared faces (hitMin becomes failMax + 1). Anything unusable is the default.
 * @param {{ failMax?: unknown, hitMin?: unknown }|null} raw
 * @returns {{ failMax: number, hitMin: number }}
 */
export function sanitizeNaturals(raw) {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_NATURALS };
  const f = wholeNumber(raw.failMax);
  const h = wholeNumber(raw.hitMin);
  const failMax = f === null ? NATURAL_ONE : Math.min(NATURAL_TWENTY - 1, Math.max(NATURAL_ONE, f));
  // A hit face below 2 would leave no face for a Natural 1: unusable, so the default
  let hitMin = h === null || h <= NATURAL_ONE ? NATURAL_TWENTY : Math.min(NATURAL_TWENTY, h);
  if (failMax >= hitMin) hitMin = failMax + 1;
  return { failMax, hitMin };
}

/** Is this range the default (a Natural 1 fails, a Natural 20 hits)? */
export function isDefaultNaturals(naturals) {
  const n = sanitizeNaturals(naturals);
  return n.failMax === DEFAULT_NATURALS.failMax && n.hitMin === DEFAULT_NATURALS.hitMin;
}

/** Is this kept d20 face a Critical Fail under the range (default: a Natural 1)? A null face is neither. */
export function isCriticalFailFace(d20, naturals = DEFAULT_NATURALS) {
  const face = typeof d20 === 'number' ? d20 : (d20 === null || d20 === undefined || d20 === '' ? NaN : Number(d20));
  if (!Number.isInteger(face)) return false;
  return face >= NATURAL_ONE && face <= sanitizeNaturals(naturals).failMax;
}

/** Is this kept d20 face a Critical Hit under the range (default: a Natural 20)? A null face is neither. */
export function isCriticalHitFace(d20, naturals = DEFAULT_NATURALS) {
  const face = typeof d20 === 'number' ? d20 : (d20 === null || d20 === undefined || d20 === '' ? NaN : Number(d20));
  if (!Number.isInteger(face)) return false;
  return face >= sanitizeNaturals(naturals).hitMin && face <= NATURAL_TWENTY;
}

/**
 * Evaluates a d20 roll against a Target Number (DC / AC) according to Sprinter RPG rules:
 * - Critical Failure: d20 shows 1
 * - Major Failure: miss by 10+ (total <= target - 10)
 * - Failure: miss by 3-9 (target - 9 <= total <= target - 3)
 * - Near Miss: miss by 1-2 (target - 2 <= total <= target - 1)
 * - Success: meet or exceed number by < 10 (target <= total <= target + 9)
 * - Amazing Success: exceed number by 10 or greater (total >= target + 10)
 * - Critical Success: d20 shows 20
 * 
 * @param {object} params
 * @param {number} params.total - Evaluated total roll including modifiers
 * @param {number|null} [params.d20Result=null] - Natural result of the d20 die
 * @param {number|null} [params.targetDC=null] - Target DC / AC
 * @param {{ failMax?: number, hitMin?: number }|null} [params.naturals=null] - the roll's Critical Fail / Hit range (null: 1 and 20)
 * @returns {string} One of COG_ROLL_OUTCOMES
 */
export function evaluateRollOutcome({ total, d20Result = null, targetDC = null, naturals = null } = {}) {
  const d20 = d20Result === null || d20Result === undefined ? NaN : Number(d20Result);
  if (isCriticalFailFace(d20, naturals)) return COG_ROLL_OUTCOMES.CRITICAL_FAILURE;
  if (isCriticalHitFace(d20, naturals)) return COG_ROLL_OUTCOMES.CRITICAL_SUCCESS;

  if (targetDC === null || targetDC === undefined || targetDC === '' || isNaN(Number(targetDC))) {
    return COG_ROLL_OUTCOMES.PENDING;
  }

  const dc = Number(targetDC);
  const rollVal = Number(total);
  const margin = rollVal - dc;

  if (margin <= -10) return COG_ROLL_OUTCOMES.MAJOR_FAILURE;
  if (margin <= -3)  return COG_ROLL_OUTCOMES.FAILURE;
  if (margin < 0)    return COG_ROLL_OUTCOMES.NEAR_MISS;
  if (margin < 10)   return COG_ROLL_OUTCOMES.SUCCESS;
  return COG_ROLL_OUTCOMES.AMAZING_SUCCESS;
}

/**
 * Whether an attack hits (the core rulebook's worked combat example): a Natural 1 always misses, a Natural 20 always hits,
 * any other face hits when the total reaches the Difficulty. The one place a hit is decided.
 * @param {number} total attack total including modifiers
 * @param {number|null} dc the target's Difficulty (Evade)
 * @param {number|null} [d20] natural die face, when known
 * @param {{ failMax?: number, hitMin?: number }|null} [naturals=null] the roll's Critical Fail / Hit range
 * @returns {boolean}
 */
export function attackHits(total, dc, d20 = null, naturals = null) {
  if (isCriticalFailFace(d20, naturals)) return false;
  if (isCriticalHitFace(d20, naturals)) return true;
  return total >= dc;
}

/**
 * Did an attack roll fumble: its kept first die shows a Critical Fail face (a Natural 1 unless the roll's range is wider)?
 * A roll with no recorded dice is judged on its total.
 * @param {Roll|object} roll
 * @param {{ failMax?: number, hitMin?: number }|null} [naturals=null]
 * @returns {boolean}
 */
export function isFumbleRoll(roll, naturals = null) {
  const results = roll?.dice?.[0]?.results ?? roll?.terms?.[0]?.results;
  if (!results) return isCriticalFailFace(roll?.total, naturals);
  return results.some((r) => (r.active ?? true) && isCriticalFailFace(r.result, naturals));
}

/**
 * Extract natural d20 die face from a Foundry Roll instance if available
 * @param {Roll|object} roll
 * @returns {number|null}
 */
export function extractD20Result(roll) {
  if (!roll) return null;
  if (typeof roll.d20Result === 'number') return roll.d20Result;

  if (Array.isArray(roll.terms)) {
    for (const term of roll.terms) {
      if (term.faces === 20 && Array.isArray(term.results)) {
        const active = term.results.filter(r => r.active !== false);
        if (active.length === 1) return Number(active[0].result);
        if (active.length > 1) {
          // Advantage / Disadvantage: if roll formula used 2d20kl, active is kept
          return Number(active[0].result);
        }
      }
    }
  }

  // Fallback: inspect dice object in dice arrays
  if (Array.isArray(roll.dice)) {
    for (const d of roll.dice) {
      if (d.faces === 20 && Array.isArray(d.results)) {
        const kept = d.results.find(r => r.active !== false) || d.results[0];
        if (kept) return Number(kept.result);
      }
    }
  }

  return null;
}

/**
 * The d20 term of a roll as it was rolled: `1d20`, or `2d20kh` / `2d20kl` under Advantage or Disadvantage. Reads the
 * same term `extractD20Result` reads. Null when the roll has no d20 term (a plain object carrying only `d20Result`).
 * @param {Roll|object} roll
 * @returns {string|null}
 */
export function d20ExpressionOf(roll) {
  const terms = Array.isArray(roll?.terms) ? roll.terms : (Array.isArray(roll?.dice) ? roll.dice : []);
  for (const term of terms) {
    if (term?.faces !== 20 || !Array.isArray(term.results)) continue;
    if (typeof term.expression === 'string' && term.expression) return term.expression;
    const count = Number.isInteger(term.number) && term.number > 0 ? term.number : term.results.length;
    const modifiers = Array.isArray(term.modifiers) ? term.modifiers.filter((m) => typeof m === 'string').join('') : '';
    return `${count}d20${modifiers}`;
  }
  return null;
}

const FAIL_DEGREES = [COG_ROLL_OUTCOMES.CRITICAL_FAILURE, COG_ROLL_OUTCOMES.MAJOR_FAILURE, COG_ROLL_OUTCOMES.FAILURE];
const DEGREE_LADDER = [...FAIL_DEGREES, COG_ROLL_OUTCOMES.NEAR_MISS, COG_ROLL_OUTCOMES.SUCCESS, COG_ROLL_OUTCOMES.AMAZING_SUCCESS, COG_ROLL_OUTCOMES.CRITICAL_SUCCESS];

/**
 * Where a degree sits on the ladder from Critical Failure (0) to Critical Success (6); -1 for an id that is not a degree
 * (`pending` included). Compares two degrees, for a settle that applies only what a better degree adds.
 * @param {string} outcome a COG_ROLL_OUTCOMES id
 * @returns {number}
 */
export function degreeRank(outcome) {
  const raw = firstScalar(outcome);
  return DEGREE_LADDER.indexOf(typeof raw === 'string' ? raw.trim() : '');
}

/**
 * Shift a check degree by a number of steps (the book's "reduce the level of a Fail by 1"). Upward from a Fail
 * degree it stops at Near Miss: a shift never turns a fail into a success. With `failOnly` (the default) only a Fail
 * degree moves; without it Near Miss and the successes move too, and negative steps move down.
 * @param {string} outcome a COG_ROLL_OUTCOMES id
 * @param {number} steps
 * @param {{ failOnly?: boolean }} [opts]
 * @returns {string} the new degree id (the same id when nothing moves or the id is unknown)
 */
export function shiftDegree(outcome, steps, { failOnly = true } = {}) {
  const raw = firstScalar(outcome);
  const id = typeof raw === 'string' ? raw.trim() : '';
  const at = DEGREE_LADDER.indexOf(id);
  const n = Math.trunc(Number(steps));
  if (at < 0 || !Number.isFinite(n) || n === 0) return id;
  if (failOnly && !FAIL_DEGREES.includes(id)) return id;
  let to = Math.max(0, Math.min(DEGREE_LADDER.length - 1, at + n));
  const nearMiss = DEGREE_LADDER.indexOf(COG_ROLL_OUTCOMES.NEAR_MISS);
  if (FAIL_DEGREES.includes(id) && n > 0) to = Math.min(to, nearMiss);
  return DEGREE_LADDER[to];
}
