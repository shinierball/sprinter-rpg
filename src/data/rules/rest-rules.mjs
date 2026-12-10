/**
 * src/data/rules/rest-rules.mjs
 * How long each rest takes (core p. 94): one hour of non-combat rest, a 2-hour short rest, an 8-hour long rest and a full day
 * (`DAY_HOURS`). A personal space's upgrades can save hours of a long rest, but never below a short rest's 2 hours (house rule,
 * Question 3988 (a)), unless one lowers that minimum (`restFloorDrop`; down to 0, an instant rest, from the 9th floor).
 */
import { DAY_HOURS } from '../../utils/time/timing.mjs';

export const ONE_HOUR_REST_HOURS = 1;
export const SHORT_REST_HOURS = 2;
export const LONG_REST_HOURS = 8;

/** Hours each rest takes, by the crawler sheet's rest type. */
export const REST_HOURS = Object.freeze({ '1hour': ONE_HOUR_REST_HOURS, short: SHORT_REST_HOURS, long: LONG_REST_HOURS, fullDay: DAY_HOURS });

/**
 * The floor a space's rest-floor upgrades can bring the instant rest in on (house rule, Question 3988 (a) and the human's note: the best
 * rest upgrade takes no time at all, but is not available until the 9th floor). Buying or embedding one earlier asks a Rule Break.
 */
const INSTANT_REST_MIN_FLOOR = 9;

/** The hours a rest-floor upgrade can lower the long rest's minimum by, at most: the whole short rest, which makes the long rest instant. */
export const MAX_REST_FLOOR_DROP = SHORT_REST_HOURS;

/** `restFloorDrop` as a whole number of hours from 0 to `MAX_REST_FLOOR_DROP` (anything unreadable is 0: no change). */
export function clampRestFloorDrop(drop) {
  return Math.min(MAX_REST_FLOOR_DROP, Math.max(0, Math.trunc(Number(drop)) || 0));
}

/**
 * The fewest hours a long rest takes when its upgrades lower the minimum by `drop` hours: a short rest's 2, less the largest drop.
 * @param {number} [drop] the largest `restFloorDrop` among the space's upgrades (default 0: the short rest's own 2)
 * @returns {number} 0 (instant) to `SHORT_REST_HOURS`
 */
export function restFloorHours(drop = 0) {
  return SHORT_REST_HOURS - clampRestFloorDrop(drop);
}

/** The most hours a personal space can save from a long rest when its minimum is `floorHours`. */
export function maxRestHoursSaved(floorHours = SHORT_REST_HOURS) {
  return LONG_REST_HOURS - floorHours;
}

/**
 * Hours a long rest takes when upgrades save `saved` of them (clamped to 0 .. what the minimum allows).
 * @param {number} saved
 * @param {number} [floorHours] the rest's minimum (`restFloorHours`); default a short rest's 2
 * @returns {number}
 */
export function longRestHours(saved, floorHours = SHORT_REST_HOURS) {
  return LONG_REST_HOURS - Math.min(maxRestHoursSaved(floorHours), Math.max(0, Number(saved) || 0));
}

/**
 * What stops an upgrade that makes the long rest instant from being taken on this floor without a Rule Break.
 * @param {number} drop the upgrade's `restFloorDrop`
 * @param {number} floor the current floor
 * @returns {null|{ floor: number }} the floor it opens on; null when it is not an instant rest or the floor is reached
 */
export function instantRestProblem(drop, floor) {
  if (clampRestFloorDrop(drop) < MAX_REST_FLOOR_DROP) return null;
  const now = Number(floor);
  return Number.isFinite(now) && now < INSTANT_REST_MIN_FLOOR ? { floor: INSTANT_REST_MIN_FLOOR } : null;
}
