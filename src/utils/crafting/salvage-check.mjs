/**
 * The Salvage Skill's numbers after a failed craft (core p. 198), as pure helpers: which Skill's check is best, whether a
 * Success could save more than Table 47 already does, what a Success keeps, and which outcomes may be rerolled. The rows
 * that carry the numbers are `craftModifiers` kinds `salvageCheck` and `craftReroll` (`row-kinds/craft-salvage.mjs`).
 */
import { COG_ROLL_OUTCOMES } from '../../documents/session/roll-outcomes.mjs';

const OUTCOME = COG_ROLL_OUTCOMES;
const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
const clampShare = (v) => Math.min(1, Math.max(0, num(v)));

/** The outcomes a Rank 15 Salvage reroll may replace: a Standard Fail or a Near Miss (never a Major or Critical Failure). */
const CRAFT_REROLL_OUTCOMES = Object.freeze([OUTCOME.FAILURE, OUTCOME.NEAR_MISS]);

/**
 * The best Salvage check among the Skills that carry one: the highest share, ties to the fewest minutes.
 * @param {Object<string, { skillId: string, skillName: string, share: number, minutes: number }>|null|undefined} salvageChecks
 *   folded per Skill by the `salvageCheck` row kind
 * @returns {{ skillId: string, skillName: string, share: number, minutes: number }|null}
 */
export function bestSalvageCheck(salvageChecks) {
  let best = null;
  for (const entry of Object.values(salvageChecks && typeof salvageChecks === 'object' ? salvageChecks : {})) {
    const share = clampShare(entry?.share);
    const minutes = Math.max(0, num(entry?.minutes));
    if (!best || share > best.share || (share === best.share && minutes < best.minutes)) {
      best = { skillId: String(entry?.skillId ?? ''), skillName: String(entry?.skillName ?? ''), share, minutes };
    }
  }
  return best;
}

/** What a Success would keep of one line: its share of the units needed, rounded down. */
const shareOf = (needed, share) => Math.floor(Math.max(0, num(needed)) * clampShare(share) + 1e-9);

/**
 * Whether a Success at this share would keep more of some salvageable line than Table 47 already did.
 * @param {Array<{ needed: number, kept: number, salvageable?: boolean }>} salvage the lines `evaluateSalvage` returned
 * @param {number} share
 */
export function salvageCheckWorthwhile(salvage, share) {
  return (Array.isArray(salvage) ? salvage : []).some((line) => line?.salvageable !== false && shareOf(line?.needed, share) > num(line?.kept));
}

/**
 * The lines after a Success: each salvageable line keeps the better of Table 47's result and its share of the units needed.
 * @returns {Array<object>} a new array; unsalvageable lines are unchanged
 */
export function applySalvageCheck(salvage, share) {
  return (Array.isArray(salvage) ? salvage : []).map((line) => {
    if (line?.salvageable === false) return { ...line };
    const needed = Math.max(0, num(line?.needed));
    const kept = Math.min(needed, Math.max(num(line?.kept), shareOf(needed, share)));
    return { ...line, kept, consumed: needed - kept };
  });
}

/** Whether a crafting outcome may be rolled again with Advantage (Rank 15). */
export function canRerollCraft(outcome) {
  return CRAFT_REROLL_OUTCOMES.includes(outcome);
}
