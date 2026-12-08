/**
 * Option lists for the item sheet's selects, precomputed with `selected` flags (CONTRIBUTING §5).
 * A stored value outside a list is kept as an extra "(Custom)" option so authors never lose it.
 */

import { COG_DAMAGE_TYPES } from '../../data/damage-types.mjs';
import { COG_TAGS } from '../../data/tag-catalog.mjs';
import { AURA_DELIVERY_TAG } from '../../data/tag-vocabulary.mjs';
import { toStringList } from '../first-scalar.mjs';
import { getCustomTags } from '../../data/tag-definitions.mjs';

export const ABILITIES = Object.freeze({ str: 'Strength', int: 'Intelligence', con: 'Constitution', dex: 'Dexterity', cha: 'Charisma' });

export const DEFAULT_DAMAGE_TYPES = COG_DAMAGE_TYPES;

/**
 * The damage types in force: the registry's (`CONFIG.COG.damageTypes`, so a module's types are included), else the built-in
 * list. The one list the item sheets' typed entries and the item-from-words vocabulary read.
 * @returns {string[]}
 */
export function configuredDamageTypes() {
  return toStringList(globalThis.CONFIG?.COG?.damageTypes ?? DEFAULT_DAMAGE_TYPES);
}

export const ARCHETYPES = Object.freeze(['Fighter', 'Mage', 'Cleric', 'Rogue', 'Bard', 'Monk', 'Paladin', 'Ranger', 'Druid', 'Warlock', 'Sorcerer', 'Barbarian']);
export const FLOORS = Object.freeze([
  'Floor 1', 'Floor 2', 'Floor 3', 'Floor 4', 'Floor 5', 'Floor 6', 'Floor 7', 'Floor 8', 'Floor 9',
  'Floor 10', 'Floor 11', 'Floor 12', 'Floor 13', 'Floor 14', 'Floor 15', 'Floor 16', 'Floor 17', 'Floor 18',
  'Overworld', 'Celestial'
]);

export const WIELD_MODES = Object.freeze([
  { id: 'one_handed', label: 'One-Handed' },
  { id: 'two_handed', label: 'Two-Handed' },
  { id: 'two_handed_disadv_1h', label: 'Two-Handed (Disadvantage if 1-Handed)' }
]);
export const TARGET_FILTERS = Object.freeze([
  { id: 'allies', label: 'Allies Only' },
  { id: 'enemies', label: 'Enemies Only' },
  { id: 'self', label: 'Self Only' },
  { id: 'all', label: 'All / Any Target' }
]);
export const CONTEST_STATS = Object.freeze([
  { id: 'str', label: 'Strength (STR)' },
  { id: 'dex', label: 'Dexterity (DEX)' },
  { id: 'con', label: 'Constitution (CON)' },
  { id: 'int', label: 'Intelligence (INT)' },
  { id: 'cha', label: 'Charisma (CHA)' }
]);
export const CONTEST_TYPES = Object.freeze([
  { id: 'dc', label: 'DC Challenge (Target rolls vs DC)' },
  { id: 'opposed', label: 'Opposed Contest (Roll vs Roll)' }
]);
/**
 * How a spell or skill reaches its target (`system.delivery`): the `delivery.*` tag entries, built-in and homebrew.
 * The stored value is the id after `delivery.`. `aura` is not offered: a spell's or Skill's aura is switched on by its Aura
 * block (`system.aura.hasAura`), and the `delivery.aura` tag is derived from that.
 */
export function deliveryModes() {
  return [...COG_TAGS, ...getCustomTags()]
    .filter((t) => t?.id && (t.namespace || String(t.id).split('.')[0]) === 'delivery')
    .map((t) => ({ id: String(t.id).slice('delivery.'.length), label: t.label || t.id }))
    .filter((mode) => mode.id !== NOT_A_DELIVERY_CHOICE);
}
const NOT_A_DELIVERY_CHOICE = AURA_DELIVERY_TAG.slice('delivery.'.length);
/** A skill's `rankSource`: its own Rank, or the current Floor (the schema's two choices). */
export const RANK_SOURCES = Object.freeze([
  { id: 'own', label: 'Own Rank' },
  { id: 'floor', label: 'Current Floor' }
]);
/** A rank-break tier's `rankDiceSource`: whose Rank the extra Rank Damage Dice use (the schema's two choices). */
export const RANK_DICE_SOURCES = Object.freeze([
  { id: 'attack', label: 'Attack Skill Rank' },
  { id: 'self', label: 'Own Rank' }
]);
export const INTERRUPT_RANGE_FROM = Object.freeze([
  { value: 'defender', label: 'Protected Ally' },
  { value: 'attacker', label: 'Attacker' }
]);

/**
 * `{ value, label, selected }` options for `values`, matching `current` case-insensitively.
 * A non-empty `current` that matches nothing is appended as `"<current> (Custom)"`, selected.
 * @param {readonly string[]} values
 * @param {*} current stored value
 * @param {{ match?: (current: string, value: string) => boolean }} [options]
 */
export function choiceOptions(values, current, { match } = {}) {
  const cur = String(current ?? '').trim();
  const matches = match ?? ((c, v) => c.toLowerCase() === v.toLowerCase());
  const options = values.map((v) => ({ value: v, label: v, selected: matches(cur, v) }));
  if (cur && !options.some((o) => o.selected)) options.push({ value: cur, label: `${cur} (Custom)`, selected: true });
  return options;
}

/** Ability keys with their short labels, in sheet order. */
export const STAT_KEYS = Object.freeze(['str', 'dex', 'con', 'int', 'cha']);

/**
 * Exact-match `{ value, label, selected }` options. `entries` are strings or `{ id, label }`; a leading blank option
 * is added when `blankLabel` is given. Unlike `choiceOptions` an unknown stored value is not appended.
 */
export function pickOptions(entries, current, { blankLabel = null } = {}) {
  const cur = String(current ?? '');
  const options = entries.map((e) => {
    const value = typeof e === 'string' ? e : e.id;
    return { value, label: typeof e === 'string' ? e : e.label, selected: cur === value };
  });
  if (blankLabel !== null) options.unshift({ value: '', label: blankLabel, selected: !cur });
  return options;
}

/** STR..CHA options for a stat select; `blankLabel` adds the leading empty choice (Auto, None). */
export function statOptions(current, { blankLabel = null } = {}) {
  return pickOptions(STAT_KEYS.map((k) => ({ id: k, label: k.toUpperCase() })), current, { blankLabel });
}
