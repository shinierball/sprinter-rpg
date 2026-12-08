import { BaseItemDataModel } from './base-item-model.mjs';
import { lightSchemaField } from '../fields/effect-fields.mjs';
import { cooldownField, useRecordsField, chargeRechargeField } from '../fields/timing-fields.mjs';
import { POTION_LOOT_TYPE, TRAP_LOOT_TYPE } from '../../data/tag-vocabulary.mjs';
import { trapSchemaFields } from '../fields/trap-fields.mjs';
import { blueprintSchemaField, recipeBookSchemaFields, enchantmentLedgerField, lootBoxSchemaFields } from '../fields/craft-fields.mjs';
import { registerStoredCopy } from '../../utils/migrations/stored-copies.mjs';

// Each recipe of a recipe book holds a copy of a blueprint item's data, so a migration of loot blueprints converts the copies too.
registerStoredCopy({ of: 'Item.loot', at: 'field:Item.loot:book' });

/** The scratch-off ticket loot type: the only value that is a scratch ticket. */
export const SCRATCH_LOOT_TYPE = 'scratch_ticket';

/**
 * Whether a loot type is a scratch-off ticket: exactly `scratch_ticket` (no substring or legacy spellings).
 * @param {*} lootType
 * @returns {boolean}
 */
export function isScratchLootType(lootType) {
  return String(lootType ?? '').trim() === SCRATCH_LOOT_TYPE;
}

/** The recipe book loot type: a book that holds many recipes (`system.book`). */
const RECIPE_BOOK_LOOT_TYPE = 'recipe_book';

/**
 * Whether a loot type is a recipe book: exactly `recipe_book`.
 * @param {*} lootType
 * @returns {boolean}
 */
export function isRecipeBookType(lootType) {
  return String(lootType ?? '').trim() === RECIPE_BOOK_LOOT_TYPE;
}

/** The crafting blueprint loot type (3.15): the sheet shows the blueprint part only for it. */
export const BLUEPRINT_LOOT_TYPE = 'blueprint';

/**
 * Whether a loot type is a crafting blueprint: exactly `blueprint`.
 * @param {*} lootType
 * @returns {boolean}
 */
export function isBlueprintLootType(lootType) {
  return String(lootType ?? '').trim() === BLUEPRINT_LOOT_TYPE;
}

/** The loot box loot type (7.3a): a box holds prizes in `system.box` and is opened in a safe room. */
export const LOOT_BOX_LOOT_TYPE = 'box';

/**
 * Whether a loot type is a loot box: exactly `box`.
 * @param {*} lootType
 * @returns {boolean}
 */
export function isLootBoxType(lootType) {
  return String(lootType ?? '').trim() === LOOT_BOX_LOOT_TYPE;
}

/** Every loot type the sheet offers, in its order: `value` is `system.lootType`, `labelKey` the word for it. */
export const LOOT_TYPE_CHOICES = Object.freeze([
  { value: 'consumable', labelKey: 'COG.LootType.consumable' },
  { value: POTION_LOOT_TYPE, labelKey: 'COG.LootType.potion' },
  { value: SCRATCH_LOOT_TYPE, labelKey: 'COG.LootType.scratch' },
  { value: 'wand', labelKey: 'COG.LootType.wand' },
  { value: 'scroll', labelKey: 'COG.LootType.scroll' },
  { value: 'treasure', labelKey: 'COG.LootType.treasure' },
  { value: 'crafting', labelKey: 'COG.LootType.crafting' },
  { value: 'quest', labelKey: 'COG.LootType.quest' },
  { value: BLUEPRINT_LOOT_TYPE, labelKey: 'COG.LootType.blueprint' },
  { value: RECIPE_BOOK_LOOT_TYPE, labelKey: 'COG.LootType.recipeBook' },
  { value: LOOT_BOX_LOOT_TYPE, labelKey: 'COG.LootType.box' },
  { value: TRAP_LOOT_TYPE, labelKey: 'COG.LootType.trap' }
].map((choice) => Object.freeze(choice)));

/** English defaults for `COG.LootType.*`, used when no language file is loaded (headless tests). */
const LOOT_TYPE_LABELS = Object.freeze({
  'COG.LootType.consumable': 'Consumable',
  'COG.LootType.potion': 'Potion',
  'COG.LootType.scratch': 'Lottery ticket',
  'COG.LootType.wand': 'Wand',
  'COG.LootType.scroll': 'Spell scroll',
  'COG.LootType.treasure': 'Treasure',
  'COG.LootType.crafting': 'Crafting material',
  'COG.LootType.quest': 'Quest item',
  'COG.LootType.blueprint': 'Blueprint',
  'COG.LootType.recipeBook': 'Recipe book',
  'COG.LootType.box': 'Loot box',
  'COG.LootType.trap': 'Trap'
});

/**
 * The player-facing word for a loot type, as the item manager's badge and the item summary print it. A type not in
 * {@link LOOT_TYPE_CHOICES} (a blank value, `potion`) reads as a consumable.
 * @param {*} lootType
 * @returns {string} `COG.LootType.*` localized, else the English default
 */
export function lootTypeLabel(lootType) {
  const type = String(lootType || 'consumable').toLowerCase().trim();
  const { labelKey } = LOOT_TYPE_CHOICES.find((choice) => choice.value === type) ?? LOOT_TYPE_CHOICES[0];
  const i18n = globalThis.game?.i18n;
  if (i18n?.has?.(labelKey) && typeof i18n.localize === 'function') return i18n.localize(labelKey);
  return LOOT_TYPE_LABELS[labelKey];
}

/**
 * Data Model for Sprinter RPG Loot and Consumable Items.
 */
export class LootDataModel extends BaseItemDataModel {
  static defineSchema() {
    const fields = globalThis.foundry.data.fields;
    return {
      ...super.defineSchema(),
      quantity: new fields.NumberField({ integer: true, min: 0, initial: 1 }),
      value: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      // True when the GM typed the price, a 0 included; a stored value above 0 is always a typed price. Off with 0 = the worth is worked out (isValueSet).
      valueSet: new fields.BooleanField({ initial: false }),
      // A merchant never sells this item for less than this many gold a unit; 0 is no minimum.
      minPrice: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
      // The id of the container item on the same actor that holds this one; '' = loose.
      containedIn: new fields.StringField({ initial: '' }),
      cooldown: cooldownField(fields),
      useRecords: useRecordsField(fields),
      lootType: new fields.StringField({ initial: 'consumable' }),
      // What a used-up unit leaves: a `CONFIG.COG.usedForms` id; blank falls to a default by loot type.
      usedInto: new fields.StringField({ initial: '' }),
      // True on the junk a used form leaves behind: it has no Use button and sits in the inventory's Used group.
      used: new fields.BooleanField({ initial: false }),
      // Set only on junk left by an item tagged `usage.restorable`: the item it was, so a recharge can restore it.
      usedFrom: new fields.SchemaField({
        identifier: new fields.StringField({ initial: '' }),
        name: new fields.StringField({ initial: '' }),
        spellIdentifier: new fields.StringField({ initial: '' })
      }),
      light: lightSchemaField(fields),
      executionMode: new fields.StringField({ initial: '' }),
      charges: new fields.SchemaField({
        value: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
        max: new fields.NumberField({ integer: true, min: 0, initial: 0 }),
        recharge: chargeRechargeField(fields)
      }),
      // The spell this item casts, by identifier; spellName is its display label.
      spellIdentifier: new fields.StringField({ initial: '' }),
      spellName: new fields.StringField({ initial: '' }),
      // The Rank a scroll's spell is cast at: set when the scroll is made, the reader cannot change it (core p. 99).
      spellRank: new fields.NumberField({ integer: true, min: 1, initial: 1 }),
      // The god a scroll of prayer names, by deity identifier: reading it adds that god to the reader's known gods (p. 163).
      deity: new fields.StringField({ initial: '' }),
      outcomes: new fields.ArrayField(new fields.ObjectField(), { initial: () => [] }),
      // What the item has been enchanted with (3.15)
      enchantments: enchantmentLedgerField(fields),
      // The crafting recipe, used when lootType is 'blueprint' (3.15, crafting-system.md 5.2)
      blueprint: blueprintSchemaField(fields),
      // The recipes of a recipe book, used when lootType is 'recipe_book'
      book: new fields.SchemaField(recipeBookSchemaFields(fields)),
      // The prizes of a loot box, used when lootType is 'box' (7.3a, 7.3 D1)
      box: new fields.SchemaField(lootBoxSchemaFields(fields)),
      // A trap, used when lootType is 'trap': what it does and how it is found and disarmed; a placed copy keeps these
      trap: new fields.SchemaField(trapSchemaFields(fields)),
      notes: new fields.StringField({ initial: '' }),
      description: new fields.HTMLField({ initial: '' })
    };
  }
}
