/**
 * Where a skill's base Rank comes from. `own` (default) is the Rank stored on the skill; `floor` makes the
 * Rank equal the current Floor number (the skill's Rank is simply the Floor number), so it never advances.
 * An owner whose Ranks all follow the Floor (a pet) makes every one of its skills floor-ranked.
 */
import { escapeAttr } from '../escape-attr.mjs';
import { getCurrentFloor } from '../floor/current-floor.mjs';
import { SKILL_SOFT_CAP, TUTORIAL_UPGRADE_LIMIT, highRankActive, tutorialUpgradesLocked } from './rank-limits.mjs';
import { isAdvancingType } from './spells-advance.mjs';

const asRank = (v) => Number(v) || 0;

/** The actor that owns an item, or null when it has none (or its owner cannot be read). */
function ownerOf(item) {
  try {
    return item?.parent ?? item?.actor ?? null;
  } catch (_) {
    return null;
  }
}

/** True when every Rank this actor acts at is the Floor number (a pet: core book p. 231). */
export function ranksFollowFloorOf(actor) {
  return actor?.system?.ranksFollowFloor === true;
}

/** True when the skill's Rank follows the Floor number: its own `rankSource`, or an owner whose Ranks all do. */
export function isFloorRanked(skill) {
  if ((skill?.system?.rankSource ?? skill?.rankSource) === 'floor') return true;
  return ranksFollowFloorOf(ownerOf(skill));
}

/**
 * The skill's base Rank before bonuses: the current Floor for a floor-ranked skill, else its stored Rank. A mob's floor-ranked
 * skill takes the Floor its owner counts: the owner's derived `floorBonus` (the AI Imbalance dial's share, 0 while that is off).
 */
export function baseRankOf(skill) {
  if (isFloorRanked(skill)) return getCurrentFloor() + (Number(ownerOf(skill)?.system?.attributes?.floorBonus) || 0);
  return Number(skill?.system?.rank ?? skill?.rank) || 0;
}

/** True when the owner's derivation wrote this item's Modified Rank, from the Rank it has now (an edit not derived yet is stale). */
const rankIsDerived = (item) => Number.isFinite(item?.modifiedRank) && Number.isFinite(item?.storedRank) && item.storedRank === baseRankOf(item);

/**
 * The Rank an item acts at: its Modified Rank when its owner derived one, else the highest Rank it carries, with a stored Rank past the
 * soft cap held at the soft cap (skills only) while its crawler is below the Sixth Floor. A pet's stored Rank is never
 * read: its Rank is the derived one (the Floor plus gear and buffs). Roll, damage and Rank-gated readers use this,
 * never the stored `system.rank` on its own.
 * @param {object} item a skill or spell, or an item-like object
 * @returns {number}
 */
export function actingRank(item) {
  const sys = item?.system ?? {};
  const owner = ownerOf(item);
  let stored = ranksFollowFloorOf(owner) ? 0 : asRank(sys.rank ?? item?.rank);
  if (isAdvancingType(item) && stored > SKILL_SOFT_CAP && owner && !highRankActive(owner)) stored = SKILL_SOFT_CAP;
  // The owner's derivation has the last word, so a penalty (a negative `rank_bonus`) lowers the Rank as a bonus raises it.
  if (owner && rankIsDerived(item)) return asRank(item.modifiedRank);
  return Math.max(asRank(item?.modifiedRank), asRank(sys.modifiedRank), asRank(item?.effectiveRank), asRank(sys.effectiveRank), stored);
}

/**
 * The Rank an item's own Upgrades are judged at: the Rank itself, held to `TUTORIAL_UPGRADE_LIMIT` while its owner is a crawler
 * below the Third Floor (Crawlers p. 22: the Rank still counts, its Rank 10 and 15 Upgrades wait). Everything an item gains at a
 * Rank outside `rankBreaks` (a row's `minRank` and `maxRank`, a rank damage part, a variant, a band, `critMultiplierR15`) reads
 * this; `resolveReachedRankBreaks` holds the breaks themselves. `Infinity` (list everything) stays.
 * @param {object} item the item that carries the Upgrade
 * @param {number} rank the Rank it is used at
 * @returns {number}
 */
export function upgradeRankOf(item, rank) {
  const held = Number.isFinite(rank) && rank > TUTORIAL_UPGRADE_LIMIT && tutorialUpgradesLocked(ownerOf(item));
  return held ? TUTORIAL_UPGRADE_LIMIT : rank;
}

/** A Rank a cast names: a positive whole number (a string from a button's dataset counts), else 0. */
function namedCastRank(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

/**
 * The Rank a spell is cast, rolled and displayed at: a Rank the cast names (`opts.castRank`, a scroll's written Rank,
 * core p. 99) when it is a positive whole number, else the spell's derived Rank (see `derivedCastRank`). Every spell
 * read of a Rank goes here.
 * @param {object} spell a spell item or an item-like object
 * @param {{ castRank?: number|string }} [opts] the cast's options
 * @returns {number}
 */
export function castRankOf(spell, opts = {}) {
  const named = namedCastRank(opts?.castRank);
  if (named) return named;
  return derivedCastRank(spell);
}

/**
 * The spell's derived Modified Rank when it has one (its owner's derivation: the soft cap below the Sixth Floor, a pet's
 * Floor, gear and `rank_bonus` rows, negative ones included), else its stored Rank; at least 1.
 */
function derivedCastRank(spell) {
  const sys = spell?.system ?? {};
  const derived = sys.modifiedRank === null || sys.modifiedRank === undefined || sys.modifiedRank === '' ? NaN : Number(sys.modifiedRank);
  return Math.max(Number.isFinite(derived) ? derived : Number(sys.rank) || 0, 1);
}

/**
 * The Rank a card button names, as a cast option: `{ castRank }` from its `data-cast-rank`, or `{}` when it has none.
 * @param {{ dataset?: { castRank?: string } }} button
 * @returns {{ castRank?: number }}
 */
export function castRankOption(button) {
  const named = namedCastRank(button?.dataset?.castRank);
  return named ? { castRank: named } : {};
}

/**
 * The `data-cast-rank` attribute (with its leading space) a card's follow-up button carries so the damage and attack
 * rolls use the Rank the cast named; '' when the cast named none.
 * @param {{ castRank?: number|string }} [opts]
 * @returns {string}
 */
export function castRankDataAttr(opts = {}) {
  const named = namedCastRank(opts?.castRank);
  return named ? ` data-cast-rank="${escapeAttr(named)}"` : '';
}
