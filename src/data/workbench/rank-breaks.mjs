/**
 * src/data/workbench/rank-breaks.mjs
 * Where a new Rank break goes on a draft: the Rank it starts at and the id it is stored under. A Rank break is an entry of the map
 * `system.rankBreaks` (`rankBreaksField`); its id is opaque (its Rank is its own `rank`, never read from the id) and a rename of
 * the `rank` blank never renames it. Pure.
 */
import { RANK_BREAK_THRESHOLDS } from '../tag-vocabulary.mjs';

/** The Ranks the book's breaks come at (5, 10, 15, 20), lowest first. */
const BREAK_RANKS = Object.freeze(Object.values(RANK_BREAK_THRESHOLDS).sort((a, b) => a - b));

/** The draft's breaks as `[id, break]`, skipping an entry that is not an object (a stale deletion key, a null). */
export function rankBreakEntries(system) {
  const stored = system?.rankBreaks;
  return stored && typeof stored === 'object'
    ? Object.entries(stored).filter(([, tier]) => tier && typeof tier === 'object')
    : [];
}

/**
 * The Rank a new break starts at: the first of the book's break Ranks at which the draft has no break yet; the last one when all
 * are taken (a new break is never refused).
 * @param {object} system the draft's `system`
 * @returns {number}
 */
export function nextBreakRank(system) {
  const taken = new Set(rankBreakEntries(system).map(([, tier]) => Math.floor(Number(tier.rank))));
  return BREAK_RANKS.find((rank) => !taken.has(rank)) ?? BREAK_RANKS.at(-1);
}

/**
 * The id a new break at `rank` is stored under: `rank<R>` when free, else `rank<R>-2`, `rank<R>-3`, ... The first free one, so the id
 * is the same for the same draft.
 * @param {object} system the draft's `system`
 * @param {number} rank
 * @returns {string}
 */
export function rankBreakKeyFor(system, rank) {
  const used = new Set(Object.keys(system?.rankBreaks && typeof system.rankBreaks === 'object' ? system.rankBreaks : {}));
  const base = `rank${rank}`;
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}
