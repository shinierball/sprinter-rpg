/**
 * Disarming a placed trap (core book pp. 185, 258): which skill a crawler rolls, how long it takes, how many successes it needs
 * and against what Difficulty. Pure; `documents/obstacle/trap-disarm.mjs` calls it.
 */
import { DEFAULT_DISARM_CHECKS } from './obstacle-rules.mjs';

/** The skill that neutralises a trap without the trap-maker's workstation (p. 185), found by its identity tag, never by name. */
const BACKFIRE_IDENTIFIER = 'backfire';
export const BACKFIRE_QUERY = Object.freeze({ any: [`id.skill.${BACKFIRE_IDENTIFIER}`] });

/** Neutralising a trap takes 10 minutes, and 5 from Rank 5 (p. 185). */
const BACKFIRE_NEUTRALISE_MINUTES = 10;
const BACKFIRE_FAST_MINUTES = 5;
const BACKFIRE_FAST_RANK = 5;

const whole = (v) => Math.max(0, Math.trunc(Number(v)) || 0);

/**
 * Minutes a Backfire disarm takes at a Modified Rank (p. 185).
 * @param {number} rank
 * @returns {number}
 */
export function backfireMinutes(rank) {
  return whole(rank) >= BACKFIRE_FAST_RANK ? BACKFIRE_FAST_MINUTES : BACKFIRE_NEUTRALISE_MINUTES;
}

/**
 * Which way a crawler disarms (Question 1890 (a)): Backfire when owned, else an owned skill the trap's disarm query names
 * ("the closest applicable Skill", p. 258), else an Int Stat Check the GM may accept.
 * @param {{ backfire: object|null, others: object[] }} owned the owned Backfire entry and the other owned matches
 * @returns {{ route: 'backfire'|'skill'|'stat', options: object[] }} `options` are the skills to roll (more than one means the disarmer picks)
 */
export function disarmRoute({ backfire = null, others = [] } = {}) {
  if (backfire) return { route: 'backfire', options: [backfire] };
  if (others.length) return { route: 'skill', options: others };
  return { route: 'stat', options: [] };
}

/**
 * The `difficultyFor` spec of a disarm: a typed `disarm.dc` wins, else the trap's own find Difficulty (p. 258). Only with no
 * Difficulty of the author's, the stand-in Int Stat Check uses the Stat Check formula (`10 + Floor`, p. 59).
 * @param {{ disarm?: { dc?: number|null } }} trap
 * @param {{ mode: string }} findSpec the trap's find spec
 * @param {'backfire'|'skill'|'stat'} route
 * @returns {object}
 */
export function disarmSpecOf(trap, findSpec, route) {
  const dc = trap?.disarm?.dc;
  if (dc !== null && dc !== undefined && dc !== '' && Number.isFinite(Number(dc))) return { mode: 'typed', value: Math.trunc(Number(dc)) };
  if (route === 'stat' && findSpec?.mode === 'unopposed') return { mode: 'stat' };
  return findSpec ?? { mode: 'unopposed' };
}

/** Successful checks a trap needs to be disarmed (p. 258: one for a simple trap). */
export function disarmChecksNeeded(trap) {
  return Math.max(1, whole(trap?.disarm?.checks) || DEFAULT_DISARM_CHECKS);
}
