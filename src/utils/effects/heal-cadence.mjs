import { SECONDS_PER_ROUND } from '../time/timing.mjs';
import { STAT_KEYS } from '../ui/field-options.mjs';

/**
 * When a buff's per-round heal (`system.healingPerRound`) fires. The default cadence is every round, as a buff has always
 * healed. A slower buff heals on every `every`-th round (each `every` x 10 seconds on the world clock); naming a Stat
 * makes it heal every round while the buff's Rank is at least the bearer's Mod in that Stat (p. 57: a short Stat name is its Mod). Pure: nothing here reads a document.
 */

const DEFAULT_CADENCE = Object.freeze({ every: 1, fastAtStat: '' });

/**
 * A buff's sanitised cadence; a missing or bad block reads as every round.
 * @param {object} buff a buff item, or a buff-shaped entry
 * @returns {{ every: number, fastAtStat: string }}
 */
export function healCadenceOf(buff) {
  const block = buff?.system?.healingCadence;
  if (!block || typeof block !== 'object') return { ...DEFAULT_CADENCE };
  const every = Math.floor(Number(block.every));
  const stat = String(block.fastAtStat ?? '').trim().toLowerCase();
  return { every: every >= 1 ? every : 1, fastAtStat: STAT_KEYS.includes(stat) ? stat : '' };
}

/**
 * A buff's sanitised Mana cadence (`system.manaCadence`), in the shape `healsOnRound` and `healsOverClock` take; a missing or bad
 * block reads as every round. It names no Stat: a Mana restore has no fast lane.
 * @param {object} buff a buff item, or a buff-shaped entry
 * @returns {{ every: number, fastAtStat: '' }}
 */
export function manaCadenceOf(buff) {
  const every = Math.floor(Number(buff?.system?.manaCadence?.every));
  return { every: every >= 1 ? every : 1, fastAtStat: '' };
}

/**
 * Whether it heals every round: the cadence is every round, or it names a Stat and the Rank has reached the Mod. A Rank of 0
 * (a copy nothing ranked) is below every Mod.
 * @param {{ every: number, fastAtStat: string }} cadence
 * @param {{ rank?: number, abilities?: object }} bearer the buff's Rank and the bearer's derived abilities (`system.abilities`)
 * @returns {boolean}
 */
export function healsFast(cadence, { rank = 0, abilities = {} } = {}) {
  if (cadence.every <= 1) return true;
  if (!cadence.fastAtStat) return false;
  const have = Number(rank) || 0;
  return have > 0 && have >= (Number(abilities?.[cadence.fastAtStat]?.mod) || 0);
}

/**
 * Whether the round that just closed heals.
 * @param {{ every: number }} cadence
 * @param {boolean} fast the result of `healsFast`
 * @param {number} round
 * @returns {boolean}
 */
export function healsOnRound(cadence, fast, round) {
  return fast || (Number(round) || 0) % cadence.every === 0;
}

/**
 * How many heals the world clock earned between two times: the interval boundaries it crossed (a round, or `every`
 * rounds when slow). Many small steps add up to the same total as one big one; a clock that moved backwards earns nothing.
 * @param {{ every: number }} cadence
 * @param {boolean} fast the result of `healsFast`
 * @param {number} from world seconds before
 * @param {number} to world seconds after
 * @returns {number}
 */
export function healsOverClock(cadence, fast, from, to) {
  const start = Number(from);
  const end = Number(to);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  const interval = (fast ? 1 : cadence.every) * SECONDS_PER_ROUND;
  return Math.floor(end / interval) - Math.floor(start / interval);
}

const rankOf = (buff) => Number(buff?.system?.rank) || 0;
const stacks = (buff) => buff?.system?.repeat?.mode === 'stack';

/**
 * One heal source per buff identifier: of the sources of a buff that does not stack, the one with the highest Rank
 * (a tie goes to a source no Skill keeps, then the first listed). A stacking buff, and a buff with no identifier, pass through.
 * @param {object[]} buffs buff items or entries (`system.identifier`, `system.rank`, `system.repeat.mode`, `sourceSkillId` when a Skill keeps it)
 * @returns {object[]} the survivors, in the input order
 */
export function strongestHealSources(buffs) {
  const best = new Map();
  for (const buff of buffs) {
    const id = String(buff?.system?.identifier ?? '').trim();
    if (!id || stacks(buff)) continue;
    const held = best.get(id);
    if (!held) { best.set(id, buff); continue; }
    const better = rankOf(buff) > rankOf(held) || (rankOf(buff) === rankOf(held) && held.sourceSkillId && !buff.sourceSkillId);
    if (better) best.set(id, buff);
  }
  return buffs.filter((buff) => {
    const id = String(buff?.system?.identifier ?? '').trim();
    return !id || stacks(buff) || best.get(id) === buff;
  });
}
