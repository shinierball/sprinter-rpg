/**
 * Forced movement judged per Evade degree: a hit's moves are worked out for a plain Fail, a Major Fail and a Critical Fail
 * (core p. 80), then merged into one entry per way so the card prints the line once and says which degree it needs.
 */
import { langText } from '../lang-text.mjs';

/** The Evade failure degrees a line is judged at, mildest first. */
export const FORCED_MOVE_DEGREES = Object.freeze(['fail', 'major_fail', 'critical_fail']);

/** English fallbacks of the `COG.ForcedMove.*` lang keys (lang/en.json holds the same text). */
const JUDGE_TEXT = Object.freeze({
  'COG.ForcedMove.GateMajor': 'on an Evade Major Fail or worse',
  'COG.ForcedMove.GateCritical': 'on a Natural 1 (Evade)'
});
const judgeText = langText(JUDGE_TEXT);

/**
 * @typedef {{ feet: number, label: string }|null} DegreeMove
 * @typedef {{ fail: DegreeMove, major_fail: DegreeMove, critical_fail: DegreeMove }} ByDegree
 */

/**
 * Merge the three per-degree results of `collectForcedMoves` into one entry per way.
 * @param {{ fail?: Array<{ kind: string, feet: number, label: string }>, major_fail?: Array<object>, critical_fail?: Array<object> }} movesPerDegree
 * @returns {Array<{ kind: string, byDegree: ByDegree }>} ways in the order they first appear, mildest degree first
 */
export function mergeByDegree(movesPerDegree) {
  const merged = new Map();
  for (const degree of FORCED_MOVE_DEGREES) {
    for (const move of movesPerDegree?.[degree] ?? []) {
      if (!merged.has(move.kind)) merged.set(move.kind, { kind: move.kind, byDegree: { fail: null, major_fail: null, critical_fail: null } });
      merged.get(move.kind).byDegree[degree] = { feet: move.feet, label: move.label ?? '' };
    }
  }
  return [...merged.values()];
}

/** Runs of equal distance across the degrees: `[{ from: degree, feet }]`, a degree with no move leaving a gap. */
function segmentsOf(byDegree) {
  const segments = [];
  let prev;
  for (const degree of FORCED_MOVE_DEGREES) {
    const feet = byDegree?.[degree]?.feet ?? null;
    if (feet !== prev && feet !== null) segments.push({ from: degree, feet });
    prev = feet;
  }
  return segments;
}

const gateOf = (degree) => (degree === 'critical_fail' ? judgeText('COG.ForcedMove.GateCritical') : judgeText('COG.ForcedMove.GateMajor'));

/**
 * What a line says about the Evade it needs: '' when every degree gives the same distance, "on an Evade Major Fail or worse"
 * or "on a Natural 1 (Evade)" for a move that starts at that degree, and "5 ft; 15 ft on an Evade Major Fail or worse"
 * when the distance changes with the degree.
 * @param {ByDegree} byDegree
 * @returns {string}
 */
export function forcedMoveGateText(byDegree) {
  const segments = segmentsOf(byDegree);
  if (segments.length === 0) return '';
  if (segments.length === 1) return segments[0].from === 'fail' ? '' : gateOf(segments[0].from);
  return segments.map((s) => (s.from === 'fail' ? `${s.feet} ft` : `${s.feet} ft ${gateOf(s.from)}`)).join('; ');
}

/** The `blocks` of a click, in the order the confirm lists them. */
const BLOCK_ORDER = Object.freeze(['evaded', 'gate', 'immovable']);

/**
 * What a click on a Move button asks for, from the target's real state (core pp. 70, 80, 95). The Evade held ("none") and a
 * degree the line does not reach are Rule Breaks, as is moving an immovable creature; the target's reduction only shortens
 * the distance.
 * @param {{ byDegree: ByDegree, degree: 'none'|'fail'|'major_fail'|'critical_fail', immovable?: boolean, resistFeet?: number }} p
 * @returns {{ feet: number, blocks: Array<'evaded'|'gate'|'immovable'>, gateDegree: string|null, reducedFrom: number|null }}
 *   `feet` is the distance after the reduction; `gateDegree` the degree the line needs when the gate is not met;
 *   `reducedFrom` the distance before the reduction when there is one
 */
export function judgeForcedMove({ byDegree, degree, immovable = false, resistFeet = 0 }) {
  const blocks = [];
  let gateDegree = null;
  let base;
  if (degree === 'none') {
    blocks.push('evaded');
    // the mildest distance the line has: the Fail's, else the first degree that has one
    base = FORCED_MOVE_DEGREES.map((d) => byDegree?.[d]?.feet ?? 0).find((feet) => feet > 0) ?? 0;
  } else if (byDegree?.[degree]) {
    base = byDegree[degree].feet;
  } else {
    blocks.push('gate');
    const next = FORCED_MOVE_DEGREES.slice(FORCED_MOVE_DEGREES.indexOf(degree) + 1).find((d) => byDegree?.[d]);
    gateDegree = next ?? null;
    base = next ? byDegree[next].feet : 0;
  }
  if (immovable) blocks.push('immovable');
  const resist = Math.max(0, Math.floor(Number(resistFeet) || 0));
  return {
    feet: Math.max(0, base - resist),
    blocks: BLOCK_ORDER.filter((b) => blocks.includes(b)),
    gateDegree,
    reducedFrom: resist > 0 ? base : null
  };
}
