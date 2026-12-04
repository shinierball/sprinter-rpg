/**
 * The two clock lengths every time rule shares. A leaf module (imports nothing) so a pure rules table can read the
 * length of a day without joining the scalar engine's import cycle; `timing.mjs` re-exports both.
 */

export const SECONDS_PER_HOUR = 3600;
/** Minutes in an hour: the unit a concoction or an infusion is timed in (core p. 227). */
export const MINUTES_PER_HOUR = 60;
/** Seconds in a minute on the floor clock (the hour is the one `SECONDS_PER_HOUR` names). */
export const SECONDS_PER_MINUTE = SECONDS_PER_HOUR / MINUTES_PER_HOUR;

/**
 * Seconds a number of minutes takes on the floor clock, for advancing world time. A negative, non-numeric or fractional
 * count is read as whole non-negative minutes (0 for anything unreadable).
 * @param {number} minutes
 * @returns {number}
 */
export const minutesToSeconds = (minutes) => Math.max(0, Math.trunc(Number(minutes)) || 0) * SECONDS_PER_MINUTE;

/** A day is 30 floor-clock hours, not 24 (core p. 63; the grind day). */
export const DAY_HOURS = 30;
