/**
 * The measured band of a simulated fight (8.10): which of Table 49's four described outcomes (core p. 268) the fight's odds match.
 * The thresholds are this system's reading of the book's prose, not the book's numbers, and are calibrated after the window exists
 * (S5 a, S14 d). Pure: rates in, a band id out.
 */

/** Overwhelming: a crawler dies in at least this share of runs. */
const OVERWHELMING_MIN_DEATH_RATE = 0.05;
/** Strong tops out here: a crawler going Dying in more than this share of runs is Overwhelming. */
const STRONG_MAX_DYING_RATE = 0.4;
/** Moderate tops out here: a crawler going Dying in at least this share of runs is Strong. */
const MODERATE_MAX_DYING_RATE = 0.1;
/** Weak: at most this share of runs may fail the test (no crawler goes Dying and none loses more than `WEAK_MAX_DAMAGE_SHARE` of its slots; Questions 5134 d, 5151 b). */
const WEAK_MAX_DYING_RATE = 0.05;
/**
 * Weak: a crawler's gross slots lost in a run (the running `slotsLost` total, which healing never subtracts from; slots a temporary
 * bar absorbed count) may be at most this share of its own normal max slots (Question 5151 b; the 0.5 is provisional, Question 5152).
 */
export const WEAK_MAX_DAMAGE_SHARE = 0.5;

/** The thresholds as one frozen record, for a report that shows them beside the measured band. */
export const OUTCOME_THRESHOLDS = Object.freeze({
  overwhelmingMinDeathRate: OVERWHELMING_MIN_DEATH_RATE,
  strongMaxDyingRate: STRONG_MAX_DYING_RATE,
  moderateMaxDyingRate: MODERATE_MAX_DYING_RATE,
  weakMaxDyingRate: WEAK_MAX_DYING_RATE,
  weakMaxDamageShare: WEAK_MAX_DAMAGE_SHARE
});

/** The four bands, easiest first (Table 49's order). */
const BAND_ORDER = Object.freeze(['weak', 'moderate', 'strong', 'overwhelming']);

/** @param {string} band @returns {number} its place from 0 (weak); -1 for an unknown band */
export const bandRank = (band) => BAND_ORDER.indexOf(band);

/**
 * The band the odds match, tested hardest first: Overwhelming, Strong, Weak, then Moderate for anything else.
 * @param {{ anyDyingRate: number, anyDeathRate: number, weakRunRate: number }} rates `weakRunRate`: the share of runs with no crawler Dying and none over the damage share (`WEAK_MAX_DAMAGE_SHARE`)
 * @param {{ hasBoss?: boolean }} [opts] a boss in the roster shows no band (every boss battle is lethal, as the tracker does)
 * @returns {'weak'|'moderate'|'strong'|'overwhelming'|null}
 */
export function measuredBand({ anyDyingRate, anyDeathRate, weakRunRate }, { hasBoss = false } = {}) {
  if (hasBoss) return null;
  if (anyDeathRate >= OVERWHELMING_MIN_DEATH_RATE || anyDyingRate > STRONG_MAX_DYING_RATE) return 'overwhelming';
  if (anyDyingRate >= MODERATE_MAX_DYING_RATE) return 'strong';
  if (weakRunRate >= 1 - WEAK_MAX_DYING_RATE) return 'weak';
  return 'moderate';
}

/**
 * The span of `anyDyingRate` a band covers (the Weak damage-share test and the death test are ignored; Tune adds `weakShortfall` for a Weak request).
 * @param {'weak'|'moderate'|'strong'|'overwhelming'} band
 * @returns {{ min: number, max: number }}
 */
export function dyingRateRange(band) {
  switch (band) {
    case 'weak': return { min: 0, max: WEAK_MAX_DYING_RATE };
    case 'moderate': return { min: WEAK_MAX_DYING_RATE, max: MODERATE_MAX_DYING_RATE };
    case 'strong': return { min: MODERATE_MAX_DYING_RATE, max: STRONG_MAX_DYING_RATE };
    default: return { min: STRONG_MAX_DYING_RATE, max: 1 };
  }
}

/** @param {number} weakRunRate @returns {number} how far the share of clean runs lies below what Weak needs (0 when it is enough) */
export const weakShortfall = (weakRunRate) => Math.max(0, 1 - WEAK_MAX_DYING_RATE - weakRunRate);
