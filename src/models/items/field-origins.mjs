import { ADVANCEMENT_STATE_KEYS, DURATION_STATE_KEYS } from '../fields/timing-fields.mjs';
import { ACTIVATION_STATE_KEYS } from '../fields/activation-fields.mjs';

/**
 * Where each item `system` path comes from, which is what the compendium sync reads to decide what it may write onto an
 * item a crawler or the world already owns:
 *   book    the book supplies it; written when the book document carries the key
 *   play    the owner's (a rank, a Used mark, a quantity, a clock); never written by the sync
 *   rows    an array in `ENCHANTMENT_ROW_ARRAYS`: the book's rows, then the owner's rows an enchantment stamped
 *   tags    `system.tags`: the book's tags, then the owner's state and enchantment tags
 *   recipes a recipe book's `book.recipes`: merged by recipe id (a reader's `seenBy` and a collected recipe stay)
 * A path with no entry that has entries under it is a parent: it covers nothing itself, so a new child of it is
 * unclassified until someone classifies it (the coverage test in tests/models/item-field-origins.test.mjs fails first).
 * The rule for a play path: some code outside a sheet or a creator writes it during play.
 */
const BOOK = 'book';
const PLAY = 'play';
const ROWS = 'rows';
const TAGS = 'tags';
const RECIPES = 'recipes';

/** The three top-level keys of an item that carries an aura (`active`, who it put effects on, and its state). */
const AURA_STATE_KEYS = Object.freeze(['active', 'appliedAllyUuids', 'auraState']);

/**
 * What a user may hand-edit on an owned copy that the book also supplies. Under Question 2939 (a) the book's value wins;
 * a 2915-faithful answer flips an entry to `'play'`. One switch point, composed into every type that has the key.
 */
const HAND_EDITED_ORIGINS = Object.freeze({ notes: BOOK, slot: BOOK });

/** Charges: the pool left and the next recharge stamp are play; the rest of the timeline is the book's. */
const CHARGES_ORIGINS = Object.freeze({
  'charges.value': PLAY,
  'charges.max': BOOK,
  'charges.recharge.value': BOOK,
  'charges.recharge.unit': BOOK,
  'charges.recharge.scaleBy': BOOK,
  'charges.recharge.amount': BOOK,
  'charges.recharge.nextAt': PLAY
});

/** `durationConfig`'s children: the amount is the book's (a skill's, a spell's), the clock is play. */
const DURATION_CONFIG_ORIGINS = Object.freeze({
  'durationConfig.type': BOOK,
  'durationConfig.value': BOOK,
  'durationConfig.scaleBy': BOOK,
  'durationConfig.endsWithCombat': BOOK,
  'durationConfig.endsOnSlotsLost': BOOK,
  ...Object.fromEntries(DURATION_STATE_KEYS.map((k) => [`durationConfig.${k}`, PLAY]))
});

/** A buff's activation window: the authored window is the book's, the open state is play. */
const ACTIVATION_ORIGINS = Object.freeze({
  'activation.enabled': BOOK,
  'activation.auto': BOOK,
  'activation.cooldown': BOOK,
  'activation.window': BOOK,
  ...Object.fromEntries(ACTIVATION_STATE_KEYS.map((k) => [`activation.${k}`, PLAY]))
});

const origins = (origin, keys) => Object.fromEntries(keys.map((k) => [k, origin]));
const book = (...keys) => origins(BOOK, keys);
const play = (...keys) => origins(PLAY, keys);
const rows = (...keys) => origins(ROWS, keys);

/** Keys every item type has. */
const COMMON = { ...book('identifier'), tags: TAGS };
/** Every type but an attack has a description (the book's text). */
const DESCRIBED = { ...COMMON, ...book('description') };
const AURA = play(...AURA_STATE_KEYS);
const ADVANCEMENT = play(...ADVANCEMENT_STATE_KEYS);

const SKILL = {
  ...DESCRIBED, ...AURA, ...ADVANCEMENT, ...DURATION_CONFIG_ORIGINS,
  ...play('rank', 'boonBonus', 'specialty', 'useRecords'),
  ...rows('damageModifiers', 'defenseModifiers', 'attackModifiers', 'checkModifiers', 'asTriggers'),
  ...book(
    'rankCeiling', 'usableWhile', 'stat', 'checkType', 'checkNote', 'rankLimits', 'rankSource', 'isAttack', 'hasDamage', 'cooldown',
    'range', 'rangeFeet', 'baseDamage', 'notes', 'limitations', 'upgrades', 'popularityTriggers', 'eventTriggers', 'craftModifiers',
    'vehicleModifiers', 'rankDamageParts', 'isTechnique', 'appliesToQuery', 'assist', 'aiFavorRatings', 'requires', 'techniqueConfig',
    'optionalEffects', 'persistentBuffs', 'fumbleDebuff', 'onHit', 'critMultiplierR5', 'critMultiplierR15', 'healing', 'contest', 'interrupt', 'light',
    'rankBreaks', 'area', 'aura', 'ammunition', 'appliedBuffs', 'delivery', 'tempBars'
  )
};

const SPELL = {
  ...DESCRIBED, ...AURA, ...ADVANCEMENT, ...DURATION_CONFIG_ORIGINS,
  ...play('rank', 'useRecords'),
  ...rows('damageModifiers', 'defenseModifiers', 'attackModifiers', 'checkModifiers', 'asTriggers'),
  ...book(
    'rankCeiling', 'usableWhile', 'stat', 'manaCost', 'range', 'rangeFeet', 'duration', 'cooldown', 'checkType', 'baseDamage',
    'rankDamageParts', 'critMultiplierR5', 'critMultiplierR15', 'fumbleDebuff', 'onHit', 'optionalEffects', 'ignoreDR', 'healing',
    'contest', 'aiFavor', 'limitations', 'eventTriggers', 'quote', 'notes', 'upgrades', 'interrupt', 'rankBreaks', 'area', 'aura', 'appliedBuffs',
    'delivery', 'tempBars', 'light'
  )
};

const ATTACK = {
  ...COMMON,
  ...play('equipped', 'wieldedOneHanded', 'useRecords'),
  ...rows('damageModifiers', 'asTriggers'),
  ...book(
    'wieldMode', 'associatedSkills', 'requires', 'usableWhile', 'toHitStat', 'toHitRank', 'baseDamage', 'aiFavorRatings', 'effects',
    'critMultiplier', 'optionalEffects', 'ignoreDR', 'interrupt', 'rankBreaks', 'onHit', 'hitDifficulty', 'autoHit', 'usableAtHealthPercent', 'rangeFeet', 'area',
    'contest', 'cooldown'
  )
};

const GEAR = {
  ...DESCRIBED, ...AURA, ...CHARGES_ORIGINS, ...HAND_EDITED_ORIGINS,
  ...play('equipped', 'quantity', 'wieldedOneHanded', 'useRecords', 'enchantments', 'containedIn'),
  ...rows('grants', 'damageModifiers', 'defenseModifiers', 'attackModifiers', 'checkModifiers', 'asTriggers', 'tradeModifiers'),
  ...book(
    'value', 'valueSet', 'minPrice', 'isWeapon', 'wieldMode', 'spellIdentifier', 'spellRank', 'spellName', 'toHitStat', 'toHitRank', 'associatedSkills', 'requires', 'requirements',
    'critMultiplier', 'optionalEffects', 'ignoreDR', 'drBonus', 'aiFavorRatings', 'persistentBuffs', 'persistentDebuffs', 'onHit', 'healing',
    'baseDamage', 'craftModifiers', 'vehicleModifiers', 'manaCostModifiers', 'recoveryModifiers', 'statSubstitutions', 'popularityTriggers',
    'eventTriggers', 'reactions', 'senses', 'hasActivatedAbility', 'usedInto', 'executionMode', 'cooldown', 'outcomes', 'area', 'aura', 'ammunition',
    'tempBars', 'interrupt', 'light', 'rankBreaks'
  )
};

const LOOT = {
  ...DESCRIBED, ...CHARGES_ORIGINS,
  ...play('quantity', 'used', 'usedFrom', 'useRecords', 'enchantments', 'containedIn'),
  ...book(
    'value', 'valueSet', 'minPrice', 'cooldown', 'lootType', 'usedInto', 'light', 'executionMode', 'spellIdentifier', 'spellName', 'spellRank',
    'deity', 'outcomes', 'blueprint', 'box', 'trap', 'notes', 'book.discipline'
  ),
  'book.recipes': RECIPES
};

const BUFF = {
  ...DESCRIBED, ...ACTIVATION_ORIGINS,
  ...play('active', 'rank', 'useRecords', 'durationConfig', 'duration'),
  ...rows('grants', 'damageModifiers', 'defenseModifiers', 'attackModifiers', 'checkModifiers', 'asTriggers', 'tradeModifiers'),
  ...book(
    'healingPerRound', 'manaPerRound', 'manaCadence', 'manaScaleBy', 'healingCadence', 'debuffTimers', 'damageType', 'limbModifiers', 'vehicleModifiers', 'manaCostModifiers', 'recoveryModifiers', 'statSubstitutions',
    'popularityTriggers', 'eventTriggers', 'reactions', 'senses', 'light', 'repeat'
  )
};

const DEBUFF = {
  ...DESCRIBED,
  ...play('paused', 'roundDamageBonus', 'durationConfig', 'duration', 'awaitingPrivations'),
  ...rows('grants', 'damageModifiers', 'defenseModifiers', 'attackModifiers', 'checkModifiers'),
  ...book(
    'severity', 'damageType', 'damagePerRound', 'limbModifiers', 'vehicleModifiers', 'manaCostModifiers', 'recoveryModifiers',
    'statSubstitutions', 'reactions', 'repeat', 'alsoApplies', 'lightGate', 'secret', 'transform', 'curedBy', 'suppresses', 'escape'
  )
};

/** Race and class share the pick and the re-apply: the picks are play, the rest is the book's. */
const LORE_RACE_CLASS = {
  ...DESCRIBED,
  ...play('chosenSkills', 'chosenSpells', 'useRecords'),
  ...rows('grants', 'damageModifiers', 'defenseModifiers', 'attackModifiers', 'checkModifiers', 'tradeModifiers'),
  ...book(
    'prerequisites', 'drBonus', 'archetypes', 'grantedEffects', 'movement', 'statCaps', 'requirements', 'startingItems', 'senses',
    'manaCostModifiers', 'recoveryModifiers', 'statSubstitutions', 'popularityTriggers', 'eventTriggers'
  )
};

const RACE = { ...LORE_RACE_CLASS, ...book('heritage', 'size', 'sizeProgression') };

/** `fieldOriginOf` reads this; one entry per `ITEM_DATA_MODELS` type. Leaves only (a path under a leaf is covered by it). */
export const ITEM_FIELD_ORIGINS = Object.freeze(Object.fromEntries(Object.entries({
  skill: SKILL,
  spell: SPELL,
  attack: ATTACK,
  gear: GEAR,
  loot: LOOT,
  buff: BUFF,
  debuff: DEBUFF,
  race: RACE,
  class: LORE_RACE_CLASS,
  achievement: { ...DESCRIBED, ...play('floor', 'dateEarned', 'session'), ...book('quote', 'reward', 'rewardContents', 'category', 'tier', 'rewardBoxes', 'favor', 'xp') },
  deity: { ...DESCRIBED, ...play('bond'), ...book('title', 'temple', 'highCleric', 'sponsor', 'symbol', 'offering', 'rivals', 'signature', 'signatureEffects', 'tierEffects', 'patronage') },
  patron: { ...DESCRIBED, ...play('patronage', 'actorUuid'), ...book('title', 'availability', 'specialty', 'performanceSkills', 'skills', 'venues', 'messaging', 'quests', 'favours', 'rewards') },
  sponsor: { ...DESCRIBED, ...book('gifts', 'notes') },
  space_upgrade: {
    ...DESCRIBED,
    ...play(
      'purchased', 'craftingTable.purchasedTiers', 'craftingTable.couponTiers', 'craftingTable.acquiredAtFloor',
      'storefront.listings', 'storefront.visitorUuids', 'storefront.haggles'
    ),
    ...rows('checkModifiers'),
    ...book(
      'tier', 'cost', 'bonuses', 'training', 'craftModifiers', 'studio',
      'storefront.enabled', 'storefront.sellRate', 'storefront.buyRate', 'storefront.buys', 'storefront.acceptsHaggling',
      'craftingTable.enabled', 'craftingTable.tableTypeTag', 'craftingTable.baseTier', 'craftingTable.upgradeCostGold'
    )
  }
}).map(([type, table]) => [type, Object.freeze(table)])));

const hasPrefix = (table, path) => Object.keys(table).some((key) => key.startsWith(`${path}.`));

/**
 * The origin of one `system` path of an item type: `'book'`, `'play'`, `'rows'`, `'tags'`, `'recipes'`; `'parent'` when
 * the path is an entry's ancestor (it covers nothing itself, its walk descends into the value); `null` when no entry
 * covers it (an unlisted child of a parent, an unknown path or type).
 * @param {string} type an item type
 * @param {string} path a dotted `system` path; `[]` and `{}` markers are dropped first
 * @returns {string|null}
 */
export function fieldOriginOf(type, path) {
  const table = ITEM_FIELD_ORIGINS[type];
  if (!table || typeof path !== 'string' || !path) return null;
  const segments = path.replaceAll('[]', '').replaceAll('{}', '').split('.');
  for (let length = segments.length; length > 0; length -= 1) {
    const origin = table[segments.slice(0, length).join('.')];
    if (origin) return origin;
  }
  return hasPrefix(table, segments.join('.')) ? 'parent' : null;
}
