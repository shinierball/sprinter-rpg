/**
 * Item worth: the numbers (pure; imports one leaf helper). An item's suggested gold is worked out from the crafting
 * tables: each effect has a bonus level (core p. 224, Table 46) and a category whose factor (p. 225) says how far above 10
 * its crafting Difficulty sits; their product is the effect's D, and one curve turns the summed D of an item into gold.
 * The books give no price formula; the anchor is the one printed price of a rule, a magic guild teaching one Spell Rank for
 * 500 gold (p. 331), which is the cost of D = 4 (one bonus level of a non-passive Skill or Spell, factor 4).
 *
 * Numbers the books do not give are *proposed* and gathered in {@link proposedPrices}, which the GM may override.
 */
import { firstScalar } from '../../utils/first-scalar.mjs';
import { COG_BENEFIT_TIERS } from './point-build-tiers.mjs';

/** Gold for D = {@link PRICE_ANCHOR_D}: a magic guild teaches one Spell Rank for 500 gold (core p. 331). */
const PRICE_ANCHOR_GOLD = 500;
/** The D of one bonus level of a non-passive Skill or Spell: bonus level 1 x factor 4 (core p. 225). */
const PRICE_ANCHOR_D = 4;
/** The price curve is the square of D / anchor (the human's choice over a 1.5 power and a linear curve). */
const PRICE_CURVE_EXPONENT = 2;

/** The share of the permanent price one use of a used-up effect costs: one use is a fifth. */
export const SINGLE_USE_SHARE = 0.2;

/** A table tier bought outright as a coupon costs this many gold (core p. 223). */
export const TABLE_TIER_COUPON_GOLD = 250000;

/** A d6 of damage is one bonus level (core p. 226: an explosive's bonus is its damage in d6). */
const DIE_SIDES_PER_LEVEL = 6;
/** Extra Move is priced per 5 ft step (Table 46). */
const FEET_PER_MOVE_STEP = 5;
/** Splash is half-damage area, so half price (core p. 226: +5 ft Splash is +1 where a 5 ft Blast radius is +2). */
const SPLASH_SHARE = 0.5;

/** Each worse Evade-fail degree halves the share of the one before (a Major Fail is rarer than a Fail, a Critical Fail than a Major Fail). */
export const EVADE_DEGREE_SHARE_STEP = 0.5;

/** The Rank damage die on a weapon is bonus level 6 (core p. 224, Table 46). */
export const RANK_DAMAGE_DIE_LEVEL = 6;

/** Armor-Piercing on a weapon is bonus level 4 (core p. 224, Table 46). */
export const ARMOR_PIERCING_LEVEL = 4;

/** Anti-Piercing Armor is bonus level 3 (core p. 224, Table 46); a row that stops DR is its mirror. */
export const ANTI_PIERCING_LEVEL = 3;

/** Halving what a craft takes (time, batch minutes, materials) is worth this many minor benefits (core p. 159). */
const CRAFT_SPEED_MINORS = 2;

/** Heal-over-time and Mana over time (Table 46's Good Mana Refill): +4 for a restore over 10 rounds. */
export const HOT_LEVEL_PER_10_ROUNDS = 4;
export const HOT_ROUNDS_UNIT = 10;

/** The Table 46 levels of Resistance and Immunity, by the damage type's rarity (core p. 224, Table 10). */
const RESISTANCE_LEVEL = Object.freeze({ common: 5, uncommon: 3 });
const IMMUNITY_LEVEL = Object.freeze({ common: 9, uncommon: 6 });

/** Table 46's Damage Reflection ratios (the first number is the slots lost in one blow) and their bonus levels; the table lists 8:1, 5:1 and 3:1, and 2:1 and 1:1 continue its doubling (Question 5101 b). */
const REFLECT_LEVELS = Object.freeze([
  { ratio: 1, level: 32 }, { ratio: 2, level: 16 }, { ratio: 3, level: 8 }, { ratio: 5, level: 4 }, { ratio: 8, level: 2 }
]);

/** Table 46's healing potions: the Health Bars healed and the bonus level; four or fewer is level 1, nine or more level 10. */
const HEAL_LEVELS = Object.freeze([{ bars: 4, level: 1 }, { bars: 5, level: 2 }, { bars: 6, level: 4 }, { bars: 7, level: 6 }, { bars: 8, level: 8 }]);
const HEAL_TOP_LEVEL = 10;

/** Table 46's extra Move: +5 ft is level 3 and each further 5 ft adds 2 (+10 ft 5, +15 ft 7, +20 ft 9). */
const MOVE_FIRST_LEVEL = 3;
const MOVE_LEVEL_PER_STEP = 2;

/** A spell grant's cooldown reads at least this many hours (core p. 228: a level spent on speed stops at 1 hour). */
const INHERENT_MIN_HOURS = 1;
/** Hours of cooldown per Spell Rank by default; each bonus level of speed takes 2 hours off, each skipped level adds 5 (core p. 228). */
const INHERENT_HOURS_PER_RANK = 2;
const INHERENT_HOURS_PER_FASTER_LEVEL = 2;
const INHERENT_HOURS_PER_SLOWER_LEVEL = 5;

/**
 * The numbers the books do not give, as proposed by the design: the settings form's defaults and the engine's
 * fallbacks. Gold amounts, bonus levels per unit, or (blueprintShare) a fraction.
 */
export const PROPOSED_PRICE_DEFAULTS = Object.freeze({
  gearBase: 25,
  plainLootBase: 1,
  craftingMaterialBase: 10,
  questItem: 0,
  blueprintShare: 0.25,
  evadeBonus: 1,
  rollBonus: 1,
  advantage: 3,
  tempHp: 1,
  healAdd: 1,
  pushPer5ft: 1,
  lastingShare: 2,
  reusableShare: 1.5,
  lastingAreaShare: 2,
  momentHit: 2,
  momentAmazing: 1,
  momentCrit: 0.5,
  momentEvadeFail: 1,
  momentLethal: 0.25,
  conditionShare: 0.5,
  rankGatedShare: 0.5,
  debuffMinor: 2,
  debuffMajor: 4,
  effectImmunity: 3,
  groupSkillFactor: 2,
  mendMinor: 2,
  mendMajor: 4,
  mendAll: 6,
  // A weapon's body and its tags (bonus levels; the books give none of these)
  buildPointLevel: 1.5,
  baselineDiceLevel: 1,
  damageStat: 2,
  twoHanded: 1,
  twoHandedOneHand: 0.5,
  reach: 2,
  // Everything else a gear or loot item carries (bonus levels, feet, dice; the books give none of these)
  regenPerBar: 4,
  statModLevel: 3,
  aiFavorPoint: 0.25,
  baselineMoveFeet: 30,
  trapFloorDice: 3
});

/** The groups of the Item prices form, in the order they show. */
export const PRICE_GROUP_ORDER = Object.freeze(['bases', 'levels', 'moments', 'weapons', 'areas']);

/** The form group of every `PROPOSED_PRICE_DEFAULTS` key (a test holds the two maps in step). */
export const PROPOSED_PRICE_GROUPS = Object.freeze({
  gearBase: 'bases', plainLootBase: 'bases', craftingMaterialBase: 'bases', questItem: 'bases', blueprintShare: 'bases',
  evadeBonus: 'levels', rollBonus: 'levels', advantage: 'levels', tempHp: 'levels', healAdd: 'levels', pushPer5ft: 'levels',
  effectImmunity: 'levels', groupSkillFactor: 'levels', mendMinor: 'levels', mendMajor: 'levels', mendAll: 'levels',
  debuffMinor: 'levels', debuffMajor: 'levels', regenPerBar: 'levels', statModLevel: 'levels', aiFavorPoint: 'levels',
  baselineMoveFeet: 'levels', trapFloorDice: 'levels',
  momentHit: 'moments', momentAmazing: 'moments', momentCrit: 'moments', momentEvadeFail: 'moments', momentLethal: 'moments',
  conditionShare: 'moments', rankGatedShare: 'moments',
  buildPointLevel: 'weapons', baselineDiceLevel: 'weapons', damageStat: 'weapons', twoHanded: 'weapons',
  twoHandedOneHand: 'weapons', reach: 'weapons',
  lastingShare: 'areas', reusableShare: 'areas', lastingAreaShare: 'areas'
});

/** One typed or stored price read as a number: finite, at least 0 (`blueprintShare` at most 1); null when it is not one. */
function readPrice(key, raw) {
  const text = firstScalar(raw, '');
  const n = text === '' || typeof text === 'boolean' ? NaN : Number(text);
  const top = key === 'blueprintShare' ? 1 : Infinity;
  return Number.isFinite(n) && n >= 0 && n <= top ? n : null;
}

/**
 * The proposed numbers with a GM's stored overrides laid over them. Every value is read through `firstScalar` and must be
 * a finite number of at least 0 (`blueprintShare` at most 1); anything else reads as the default.
 * @param {object} [stored]
 * @returns {Record<string, number>}
 */
export function proposedPrices(stored = {}) {
  const raw = stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {};
  const out = {};
  for (const [key, fallback] of Object.entries(PROPOSED_PRICE_DEFAULTS)) out[key] = readPrice(key, raw[key]) ?? fallback;
  return out;
}

/**
 * What the Item Prices form stores: only the keys whose typed text reads as a valid price. A blank or unreadable field is
 * left out, so that key follows the default.
 * @param {Record<string, *>} typed the form's text by key
 * @returns {Record<string, number>}
 */
export function priceOverrides(typed = {}) {
  const raw = typed && typeof typed === 'object' ? typed : {};
  const out = {};
  for (const key of Object.keys(PROPOSED_PRICE_DEFAULTS)) {
    const n = readPrice(key, raw[key]);
    if (n !== null) out[key] = n;
  }
  return out;
}

/**
 * The gold the curve gives a summed D: 500 x (D / 4)^2. A negative D is 0.
 * @param {number} d
 * @returns {number}
 */
export function curveGold(d) {
  const n = Number(d);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return PRICE_ANCHOR_GOLD * (n / PRICE_ANCHOR_D) ** PRICE_CURVE_EXPONENT;
}

/**
 * The summed D whose price is this gold: the inverse of {@link curveGold}.
 * @param {number} gold
 * @returns {number} 0 for no gold
 */
export function goldToD(gold) {
  const n = Number(gold);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return PRICE_ANCHOR_D * (n / PRICE_ANCHOR_GOLD) ** (1 / PRICE_CURVE_EXPONENT);
}

/** Above this many gold a suggestion keeps two significant figures (core p. 56: round down). */
const ROUNDING_FLOOR = 100;
const SIGNIFICANT_FIGURES = 2;

/**
 * A suggested price rounded down: a whole number up to 100, then two significant figures (4,773 becomes 4,700).
 * @param {number} gold
 * @returns {number}
 */
export function roundPriceDown(gold) {
  const n = Math.floor(Number(gold));
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n <= ROUNDING_FLOOR) return n;
  const step = 10 ** (String(n).length - SIGNIFICANT_FIGURES);
  return Math.floor(n / step) * step;
}

/**
 * The bonus level of an inherent Spell: the inverse of `imbuedSpellPrice`. A Spell of Rank R has a default cooldown of 2R
 * hours; a faster one raises the level by 2 hours a level, a slower one lowers it by 5 hours a level, to at least 1.
 * @param {{ rank?: number, hours?: number|null }} spell `hours` null or absent reads as the default cooldown
 * @returns {number}
 */
export function inherentSpellBonus({ rank = 1, hours = null } = {}) {
  const r = Math.max(1, Math.floor(Number(rank)) || 1);
  const base = INHERENT_HOURS_PER_RANK * r;
  if (hours === null || hours === undefined || !Number.isFinite(Number(hours))) return r;
  const h = Math.max(INHERENT_MIN_HOURS, Number(hours));
  if (h < base) return r + (base - h) / INHERENT_HOURS_PER_FASTER_LEVEL;
  return Math.max(1, r - (h - base) / INHERENT_HOURS_PER_SLOWER_LEVEL);
}

/** Table 46: bonus level of a heal of this many Health Bars. */
export function healBarsBonus(bars) {
  const n = Math.floor(Number(bars));
  if (!(n >= 1)) return 0;
  return HEAL_LEVELS.find((row) => n <= row.bars)?.level ?? HEAL_TOP_LEVEL;
}

/** Table 46: bonus level of a Damage Reflection that triggers on losing this many slots (the "N" of N:1). The nearer listed ratio's level; a tie takes the dearer. */
export function reflectBonus(slots) {
  const n = Number(slots);
  if (!(n > 0)) return 0;
  let best = REFLECT_LEVELS[0];
  for (const row of REFLECT_LEVELS) if (Math.abs(row.ratio - n) < Math.abs(best.ratio - n)) best = row;
  return best.level;
}

/** Table 46: bonus level of extra Move in feet (+5 ft 3, +10 ft 5, +15 ft 7, +20 ft 9, then 2 more every 5 ft). */
export function moveBonus(feet) {
  const steps = Number(feet) / FEET_PER_MOVE_STEP;
  if (!(steps > 0)) return 0;
  return MOVE_FIRST_LEVEL + MOVE_LEVEL_PER_STEP * (steps - 1);
}

/** Table 46: bonus level of Resistance to a damage type of this rarity ('common' or 'uncommon'); null for any other rarity. */
export function resistanceBonus(rarity) {
  return RESISTANCE_LEVEL[rarity] ?? null;
}

/** Table 46: bonus level of Immunity to a damage type of this rarity ('common' or 'uncommon'); null for any other rarity. */
export function immunityBonus(rarity) {
  return IMMUNITY_LEVEL[rarity] ?? null;
}

const PLAIN_DIE = /^(\d+)d(\d+)$/i;
/** The Floor term of a round-damage formula ('1d10+F') or of a damage outcome's roll formula ('2d12 + @floor'): it is read at the table, so it prices no level of its own. */
const FLOOR_TERM = /^(F|@floor)$/i;

/**
 * The bonus level of a plain dice formula: each NdM term is N x M / 6 (a d6 is one level, core p. 226); whole numbers are
 * their value; a Floor term (`F`) adds 0. A formula with any other term is 0.
 * @param {string} formula e.g. '1d6', '2d6 + 1'
 * @returns {number}
 */
export function diceBonusLevel(formula) {
  const terms = String(formula ?? '').replace(/\s+/g, '').split('+').filter(Boolean);
  let level = 0;
  for (const term of terms) {
    const die = PLAIN_DIE.exec(term);
    if (die) level += Number(die[1]) * Number(die[2]) / DIE_SIDES_PER_LEVEL;
    else if (/^\d+$/.test(term)) level += Number(term);
    else if (!FLOOR_TERM.test(term)) return 0;
  }
  return level;
}

/**
 * The bonus level of an area covering this many spaces: the square root of the spaces, less the origin (core p. 226: a 5 ft
 * Blast radius covers 9 spaces and is +2, a 10 ft one 25 and +4).
 * @param {number} footprint spaces covered, origin counted
 * @returns {number}
 */
export function areaLevel(footprint) {
  return Math.sqrt(Math.max(1, Number(footprint) || 1)) - 1;
}

/**
 * An area with Splash: the core area's level plus half of what the Splash ring adds (core pp. 84, 226).
 * @param {number} coreFootprint spaces of the full-damage area
 * @param {number} grownFootprint spaces of the same shape grown by the Splash
 * @returns {number}
 */
export function splashedAreaLevel(coreFootprint, grownFootprint) {
  const core = areaLevel(coreFootprint);
  return core + SPLASH_SHARE * (areaLevel(grownFootprint) - core);
}

/**
 * Bonus levels of Build Points: the class builder's menu (core pp. 159-160) costs benefits in Build Points, and Table 46 prices
 * four of the same benefits in bonus levels, which a Build Point matches at `prices.buildPointLevel` (1.5) levels.
 * @param {number} points
 * @param {Record<string, number>} [prices] `proposedPrices(...)`; the proposed default when absent
 * @returns {number}
 */
export function buildPointLevel(points, prices = PROPOSED_PRICE_DEFAULTS) {
  return (Number(points) || 0) * prices.buildPointLevel;
}

/**
 * The levels a craft multiplier is worth: a time, batch or materials multiplier below 1 is a benefit of two minor benefits a
 * halving (core p. 159: a minor benefit is a modest saving), above 1 a drawback; a non-number is no change.
 * @param {number} multiplier
 * @param {Record<string, number>} [prices]
 * @returns {number}
 */
export function craftSpeedLevel(multiplier, prices = PROPOSED_PRICE_DEFAULTS) {
  const m = Number(multiplier);
  return Number.isFinite(m) ? (1 - m) * CRAFT_SPEED_MINORS * tierLevel('minor', prices) : 0;
}

/**
 * The bonus levels of a class-builder menu tier (core pp. 159-160): its Build Points at `prices.buildPointLevel` levels each.
 * @param {keyof typeof COG_BENEFIT_TIERS} tier `minor`, `moderate`, `major`, `extreme` or `epic`
 * @param {Record<string, number>} [prices]
 * @returns {number}
 */
export function tierLevel(tier, prices = PROPOSED_PRICE_DEFAULTS) {
  return buildPointLevel(COG_BENEFIT_TIERS[tier]?.cost, prices);
}
