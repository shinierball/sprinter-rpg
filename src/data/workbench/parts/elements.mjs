/**
 * src/data/workbench/parts/elements.mjs
 * The elements family: one bonus-damage part per damage type in force (`ctx.damageTypes`, so a homebrew type is offered with
 * no code). A part writes an ordinary `damageModifiers` row of mode `add` with that damage type, and finds every such row,
 * however it got there. Each built-in type has its own drawing (see `MARK_KINDS`) in its own colour token; a type this
 * system does not ship is drawn as motes in a neutral colour.
 */
import { slugifyIdentifier } from '../../../utils/identifier.mjs';
import { COG_DAMAGE_TYPES } from '../../damage-types.mjs';
import { registerWorkbenchFamily } from '../registry.mjs';

/** The dice a new bonus-damage row starts with; the part's blank edits it. */
export const BONUS_DAMAGE_START_DICE = '1d4';

/** The start of every element part's id (`bonus-damage.fire`). */
const ELEMENT_PART_PREFIX = 'bonus-damage.';

/** The mark each built-in type is drawn with (a type not listed is drawn as motes). */
const MARK_KINDS = Object.freeze({
  Fire: 'flame', Ice: 'shard', Poison: 'drip', Electric: 'bolt',
  Acid: 'bubble', Bludgeoning: 'impact', Force: 'ring', Holy: 'rays', Necrotic: 'wisp',
  Piercing: 'spike', Psychic: 'eye', Slashing: 'slash', Sonic: 'wave', Brimstone: 'ember'
});

/** A lowercase token for a damage type: its part id and its colour token (`--cog-damage-<key>`). */
const slug = slugifyIdentifier;

/** The colour token key of a damage type: its own when built in, else the shared neutral one. */
export const colourKey = (type) => (COG_DAMAGE_TYPES.some((known) => slug(known) === slug(type)) ? slug(type) : 'neutral');

/**
 * The mark a damage type is drawn with, in its colour: the built-in type's own drawing (any letter case), else motes in the
 * neutral colour. The element parts and the weapon's own dice (a damage type on `baseDamage`) both draw through it.
 * @param {string} type
 * @returns {{ kind: string, colour: string }}
 */
export function damageMark(type) {
  const known = COG_DAMAGE_TYPES.find((candidate) => slug(candidate) === slug(type));
  return { kind: MARK_KINDS[known] ?? 'motes', colour: colourKey(type) };
}

/**
 * The draft's own damage when it has dice, found at `system.baseDamage` so the dice and damage type are fields of it; a damage type of
 * its own draws that element's mark on the head (no mark otherwise: the Skill's type is not drawn).
 * @param {object} system the draft's `system`
 * @returns {Array<{ path: string, mark?: object }>}
 */
export function foundBaseDamage(system) {
  if (!String(system?.baseDamage?.dice ?? '').trim()) return [];
  const type = String(system?.baseDamage?.damageType ?? '').trim();
  return [{ path: BASE_DAMAGE_PATH, ...(type ? { mark: damageMark(type) } : {}) }];
}

/** The damage block's path: where a spell's, Skill's or weapon's own damage is found. */
const BASE_DAMAGE_PATH = 'system.baseDamage';

/** The positions of a draft's `damageModifiers` rows that add this type's damage. */
function rowIndexes(system, type) {
  const rows = Array.isArray(system?.damageModifiers) ? system.damageModifiers : [];
  return rows.flatMap((row, index) => (row?.mode === 'add' && row?.damageType === type ? [index] : []));
}

/** @returns {object} the part for one damage type */
function elementPart(type) {
  const builtIn = COG_DAMAGE_TYPES.includes(type);
  return {
    id: `${ELEMENT_PART_PREFIX}${slug(type)}`,
    group: 'elements',
    createTypes: ['weapon', 'buff', 'spell', 'skill', 'attack'],
    labelKey: 'COG.Workbench.Part.Element.Label',
    labelData: { type },
    hintKey: 'COG.Workbench.Part.Element.Hint',
    slot: 'strike',
    mark: damageMark(type),
    // A built-in type has an adjective of its own ("Flaming"); any other puts its own name in the suggested name.
    ...(builtIn ? { nameWordKey: `COG.Workbench.NameWord.${type}` } : { nameWordText: type }),
    blanks: ['dice'],
    // Dropped on a zone that takes an element (the aura), it gives that damage type.
    offers: { damageType: type },
    takesConditions: true,
    add: (system) => ({
      'system.damageModifiers': [...(system?.damageModifiers ?? []), { mode: 'add', dice: BONUS_DAMAGE_START_DICE, damageType: type }]
    }),
    find: (system) => rowIndexes(system, type).map((index) => ({ path: `system.damageModifiers.${index}` }))
  };
}

registerWorkbenchFamily({
  id: 'elements',
  createTypes: ['weapon', 'buff', 'spell', 'skill', 'attack'],
  parts: (ctx) => (ctx?.damageTypes ?? COG_DAMAGE_TYPES).map(elementPart)
});
