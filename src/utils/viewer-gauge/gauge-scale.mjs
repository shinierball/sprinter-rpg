/**
 * The viewer gauge's pure scale. A GM-set dramatic display, not a rule: the
 * books have no viewer count. Level 0-100, more viewers = further right; the flavour count is a log map of
 * the level (D1.1) shown as three significant digits and a unit word (D1.2). No `game` here.
 */
import { firstScalar } from '../first-scalar.mjs';

export const VIEWER_GAUGE_MIN = 0;
export const VIEWER_GAUGE_MAX = 100;
export const VIEWER_GAUGE_STEP = 5;
const BURIED_AT = 95;
const SPIKE_DELTA = 25;

/** Band edges, cold to hot. The words live in lang/en.json (COG.ViewerGauge.Band.<id>). */
const VIEWER_GAUGE_BANDS = Object.freeze([
  Object.freeze({ min: 0, id: 'deadAir' }),
  Object.freeze({ min: 25, id: 'tuningIn' }),
  Object.freeze({ min: 50, id: 'buzzing' }),
  Object.freeze({ min: 75, id: 'mustSee' }),
  Object.freeze({ min: BURIED_AT, id: 'record' })
]);

const DEGREES_PER_LEVEL = 180 / VIEWER_GAUGE_MAX;

/** @returns {number} an integer in 0..100; anything that is not a finite number reads as the minimum. */
export function clampLevel(raw) {
  const n = Number(firstScalar(raw, VIEWER_GAUGE_MIN));
  if (!Number.isFinite(n)) return VIEWER_GAUGE_MIN;
  return Math.min(VIEWER_GAUGE_MAX, Math.max(VIEWER_GAUGE_MIN, Math.round(n)));
}

/** SVG rotation of the needle: 0 is hard left (-180), 50 straight up (-90), 100 hard right (0). */
export function needleDegrees(level) {
  return DEGREES_PER_LEVEL * clampLevel(level) - 180;
}

/** The level a pointer at `point` means, from the angle above the hub; points below the hub clamp to the nearer end. */
export function levelFromPoint({ x, y }, { cx, cy }) {
  const dx = x - cx;
  const dy = cy - y;
  if (dy <= 0) return dx < 0 ? VIEWER_GAUGE_MIN : VIEWER_GAUGE_MAX;
  return clampLevel(VIEWER_GAUGE_MAX * (1 - Math.atan2(dy, dx) / Math.PI));
}

export function bandOf(level) {
  const n = clampLevel(level);
  return VIEWER_GAUGE_BANDS.reduce((found, band) => (n >= band.min ? band : found), VIEWER_GAUGE_BANDS[0]);
}

export function isBuried(level) {
  return clampLevel(level) >= BURIED_AT;
}

/** A change of SPIKE_DELTA or more, in either direction, flashes the frame. */
export function isSpike(prev, next) {
  return Math.abs(clampLevel(next) - clampLevel(prev)) >= SPIKE_DELTA;
}

/** SVG `d` for one band, drawn clockwise (sweep 1) from the left end of the dial. */
export function arcPath(fromLevel, toLevel, { cx, cy, r }) {
  const point = (level) => {
    const angle = (Math.PI * clampLevel(level)) / VIEWER_GAUGE_MAX;
    return `${(cx - r * Math.cos(angle)).toFixed(2)} ${(cy - r * Math.sin(angle)).toFixed(2)}`;
  };
  const large = clampLevel(toLevel) - clampLevel(fromLevel) > VIEWER_GAUGE_MAX / 2 ? 1 : 0;
  return `M ${point(fromLevel)} A ${r} ${r} 0 ${large} 1 ${point(toLevel)}`;
}

// ---- The flavour viewer count (D1.1 to D1.3) ----
const VIEWER_COUNT_BOTTOM_EXP = 3;
const VIEWER_COUNT_TOP_EXP = 18;
const DIGITS_PER_UNIT = 3; // a named unit is a power of 1000
const COUNT_SIGNIFICANT_DIGITS = 3;
/** Unit words from million up; `UNIT_FIRST_INDEX` is the power-of-1000 index of the first (thousands print as digits). */
const VIEWER_COUNT_UNITS = Object.freeze(['million', 'billion', 'trillion', 'quadrillion', 'quintillion']);
const UNIT_FIRST_INDEX = 2;

export const VIEWER_GAUGE_TOPS = Object.freeze({ quintillion: 'quintillion', bajillion: 'bajillion' });
export const DEFAULT_VIEWER_GAUGE_TOP = VIEWER_GAUGE_TOPS.quintillion;

export function clampTop(raw) {
  const top = firstScalar(raw, DEFAULT_VIEWER_GAUGE_TOP);
  return Object.hasOwn(VIEWER_GAUGE_TOPS, top) ? VIEWER_GAUGE_TOPS[top] : DEFAULT_VIEWER_GAUGE_TOP;
}

/** The power of ten of the count. Multiply first so the unit levels (20, 40, ...) are exact. */
export function viewerCountExponent(level) {
  return VIEWER_COUNT_BOTTOM_EXP + ((VIEWER_COUNT_TOP_EXP - VIEWER_COUNT_BOTTOM_EXP) * clampLevel(level)) / VIEWER_GAUGE_MAX;
}

const roundSignificant = (value) => Number(value.toPrecision(COUNT_SIGNIFICANT_DIGITS));

/**
 * `10 ^ exp` as `{ grouped }` below a million or `{ mantissa, unit }` from a million up, never built as a full number past
 * 10^15. Rounding that reaches 1000 (or a million) carries into the next unit.
 */
export function countPartsFromExponent(exp) {
  if (exp < UNIT_FIRST_INDEX * DIGITS_PER_UNIT) {
    const grouped = roundSignificant(10 ** exp);
    if (grouped < 10 ** (UNIT_FIRST_INDEX * DIGITS_PER_UNIT)) return { grouped };
    exp = UNIT_FIRST_INDEX * DIGITS_PER_UNIT;
  }
  let unitIndex = Math.floor(exp / DIGITS_PER_UNIT);
  let mantissa = roundSignificant(10 ** (exp - DIGITS_PER_UNIT * unitIndex));
  if (mantissa >= 10 ** DIGITS_PER_UNIT) {
    unitIndex += 1;
    mantissa = 1;
  }
  const last = VIEWER_COUNT_UNITS.length - 1;
  return { mantissa: String(mantissa), unit: VIEWER_COUNT_UNITS[Math.min(last, unitIndex - UNIT_FIRST_INDEX)] };
}

/** What the count line prints: `{ word: 'bajillion' }` at level 100 under that top (6286 a), else the log-map reading. */
export function viewerCountParts(level, top = DEFAULT_VIEWER_GAUGE_TOP) {
  const n = clampLevel(level);
  if (clampTop(top) === VIEWER_GAUGE_TOPS.bajillion && n === VIEWER_GAUGE_MAX) return { word: VIEWER_GAUGE_TOPS.bajillion };
  return countPartsFromExponent(viewerCountExponent(n));
}
