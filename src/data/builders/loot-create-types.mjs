/**
 * src/data/builders/loot-create-types.mjs
 * The twelve loot create types (10.60 section 6.2; Questions 3960 (c), 4540 (a)): one pseudo create type per `lootType`, as `weapon`
 * is one for gear. The consumable is the document type itself (`loot`); every other is `loot-<lootType>` with `_` written `-`
 * (`loot-scratch-ticket`). They are window and payload words only: what Create stores is a `loot` item with its `lootType`.
 * Derived from `LOOT_TYPE_CHOICES`, so no list of loot types is written twice. Pure.
 */
import { LOOT_TYPE_CHOICES, SCRATCH_LOOT_TYPE, LOOT_BOX_LOOT_TYPE } from '../../models/items/loot-model.mjs';
import { POTION_LOOT_TYPE, TRAP_LOOT_TYPE } from '../tag-vocabulary.mjs';

/** The loot type the document type `loot` itself stands for (the sheet's first choice). */
const CONSUMABLE_LOOT_TYPE = LOOT_TYPE_CHOICES[0].value;

/** The prefix of every create type but the consumable's. */
const PREFIX = 'loot-';

/** The create type of one `lootType` value in the choices (the consumable's is the document type). */
const createTypeOfChoice = (value) => (value === CONSUMABLE_LOOT_TYPE ? 'loot' : `${PREFIX}${value.replaceAll('_', '-')}`);

/** Every loot create type, in `LOOT_TYPE_CHOICES` order. */
export const LOOT_CREATE_TYPES = Object.freeze(LOOT_TYPE_CHOICES.map((choice) => createTypeOfChoice(choice.value)));

/** The loot type each create type stands for. */
const LOOT_TYPE_BY_CREATE_TYPE = new Map(LOOT_TYPE_CHOICES.map((choice) => [createTypeOfChoice(choice.value), choice.value]));

/** The lottery ticket's create type: always random, so it takes no "random pick" part. */
export const SCRATCH_TICKET_CREATE_TYPE = createTypeOfChoice(SCRATCH_LOOT_TYPE);

/** The box's create type: the box parts are offered on it alone. */
export const BOX_CREATE_TYPE = createTypeOfChoice(LOOT_BOX_LOOT_TYPE);

/** The trap's create type: the trap parts are offered on it alone. */
export const TRAP_CREATE_TYPE = createTypeOfChoice(TRAP_LOOT_TYPE);

/**
 * The create types whose use runs `outcomes`: the consumable, the potion, the scroll, the wand and the scratch ticket
 * (the other seven do nothing when used).
 */
export const USABLE_LOOT_CREATE_TYPES = Object.freeze(
  [CONSUMABLE_LOOT_TYPE, POTION_LOOT_TYPE, 'scroll', 'wand', SCRATCH_LOOT_TYPE].map(createTypeOfChoice)
);

/**
 * The create type of a loot type, read as the item category reads it (lowercased, trimmed).
 * @param {*} lootType a `system.lootType`
 * @returns {string} `loot` for the consumable, a blank or an unknown value; else `loot-<lootType>`
 */
export function lootCreateType(lootType) {
  const value = String(lootType ?? '').toLowerCase().trim();
  return LOOT_TYPE_CHOICES.some((choice) => choice.value === value) ? createTypeOfChoice(value) : 'loot';
}

/**
 * The loot type a create type stands for.
 * @param {*} createType
 * @returns {string|null} the `lootType`, or null for a create type that is not loot (`gear`, `weapon`, a document type)
 */
export function lootTypeOfCreateType(createType) {
  return LOOT_TYPE_BY_CREATE_TYPE.get(typeof createType === 'string' ? createType.trim() : '') ?? null;
}
