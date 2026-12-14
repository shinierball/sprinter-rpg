/**
 * Item categories: the groups the item picker filters by and the crawler inventory lists its items under. Gear splits
 * into weapons, armor, accessories, tattoos, patches and plain Gear (a tattoo and a patch are listed apart from the other
 * accessories; a belt is an accessory; plain Gear has no slot, 13.2); loot into consumables, scrolls, wands, lottery
 * tickets, blueprints and other items. One classifier serves both. Pure: reads only the item's type and system fields.
 */
import { isWeaponGear } from './wield-mode.mjs';
import { isAccessorySlot } from './gear-slots.mjs';
import { localiseKey } from '../lang-text.mjs';
import { isScratchLootType, isBlueprintLootType, isRecipeBookType } from '../../models/items/loot-model.mjs';

/** Gear slots with a category of their own; any other slot that is not an accessory slot is armor. */
const SLOT_CATEGORIES = Object.freeze({ tattoo: 'tattoos', patch: 'patches' });

/** The category of plain Gear (13.2): not `gear`, which the item library uses for the whole type. */
export const PLAIN_GEAR_CATEGORY = 'plain_gear';

/** Loot types the picker's Potions / Consumables tab holds. */
const CONSUMABLE_LOOT_TYPES = new Set(['consumable', 'potion']);

/**
 * @typedef {object} ItemCategoryDef
 * @property {string} id the category key (the picker's `data-category`)
 * @property {'gear'|'loot'} type the item type the category belongs to
 * @property {string} kind the setup kind that makes an item of this category (`src/data/item-setup/kinds/`)
 * @property {string} labelKey the lang key of its heading (`COG.ItemCategory.<id>`)
 * @property {string} icon Font Awesome classes
 */

/** @type {ReadonlyArray<ItemCategoryDef>} In display order: gear first, then loot, as the picker's pills run. */
export const ITEM_CATEGORIES = Object.freeze([
  { id: 'weapons', type: 'gear', kind: 'weapon', labelKey: 'COG.ItemCategory.weapons', icon: 'fa-solid fa-crosshairs' },
  { id: 'armor', type: 'gear', kind: 'gear', labelKey: 'COG.ItemCategory.armor', icon: 'fa-solid fa-shield-halved' },
  { id: 'accessories', type: 'gear', kind: 'gear', labelKey: 'COG.ItemCategory.accessories', icon: 'fa-solid fa-ring' },
  { id: 'tattoos', type: 'gear', kind: 'gear', labelKey: 'COG.ItemCategory.tattoos', icon: 'fa-solid fa-pen-nib' },
  { id: 'patches', type: 'gear', kind: 'gear', labelKey: 'COG.ItemCategory.patches', icon: 'fa-solid fa-note-sticky' },
  // Plain Gear (13.2, Question 5271): carried, never worn.
  { id: PLAIN_GEAR_CATEGORY, type: 'gear', kind: 'plain_gear', labelKey: 'COG.ItemCategory.plain_gear', icon: 'fa-solid fa-toolbox' },
  { id: 'consumables', type: 'loot', kind: 'loot', labelKey: 'COG.ItemCategory.consumables', icon: 'fa-solid fa-flask' },
  { id: 'scrolls', type: 'loot', kind: 'loot', labelKey: 'COG.ItemCategory.scrolls', icon: 'fa-solid fa-scroll' },
  { id: 'wands', type: 'loot', kind: 'loot', labelKey: 'COG.ItemCategory.wands', icon: 'fa-solid fa-wand-magic-sparkles' },
  { id: 'lottery', type: 'loot', kind: 'loot', labelKey: 'COG.ItemCategory.lottery', icon: 'fa-solid fa-ticket' },
  { id: 'blueprints', type: 'loot', kind: 'loot', labelKey: 'COG.ItemCategory.blueprints', icon: 'fa-solid fa-compass-drafting' },
  { id: 'other', type: 'loot', kind: 'loot', labelKey: 'COG.ItemCategory.other', icon: 'fa-solid fa-box' }
].map(Object.freeze));

/**
 * The localised heading of a category (`COG.ItemCategory.<id>`): the one place its words are read.
 * @param {string} id an `ITEM_CATEGORIES` id
 * @returns {string}
 */
export const itemCategoryLabel = (id) => localiseKey(`COG.ItemCategory.${id}`);

/**
 * Whether an item is plain Gear (13.2, Question 5271): a `gear` item with no slot (`system.slot` blank) that is not a
 * weapon. It is carried, never worn: it counts toward no slot, needs no limb and is in no worn list. A weapon with no slot
 * is a weapon (its flag wins).
 * @param {{type?: string, system?: object}} item
 * @returns {boolean}
 */
export function isPlainGear(item) {
  if (item?.type !== 'gear' || isWeaponGear(item)) return false;
  return String(item.system?.slot ?? '').trim() === '';
}

/**
 * The category an item falls in, or null for an item that is neither gear nor loot.
 * @param {{type?: string, system?: object}} item an Item, an index entry or a plain item object
 * @returns {string|null} an `ITEM_CATEGORIES` id
 */
export function itemCategoryOf(item) {
  const sys = item?.system ?? {};
  if (item?.type === 'gear') {
    if (isWeaponGear(item)) return 'weapons';
    if (isPlainGear(item)) return PLAIN_GEAR_CATEGORY;
    const slot = String(sys.slot || '').toLowerCase().trim();
    return SLOT_CATEGORIES[slot] ?? (isAccessorySlot(slot) ? 'accessories' : 'armor');
  }
  if (item?.type !== 'loot') return null;
  const lootType = String(sys.lootType || 'consumable').toLowerCase().trim();
  if (CONSUMABLE_LOOT_TYPES.has(lootType)) return 'consumables';
  if (lootType === 'scroll') return 'scrolls';
  if (lootType === 'wand') return 'wands';
  if (isScratchLootType(lootType)) return 'lottery';
  if (isBlueprintLootType(lootType) || isRecipeBookType(lootType)) return 'blueprints';
  return 'other';
}

/**
 * The setup kind an existing item is filed under: its category's `kind` for gear and loot, else its own type (`attack`,
 * `space_upgrade`, `skill`), else null.
 * @param {{ type?: string, system?: object }} item
 * @returns {string|null}
 */
export function itemKindOf(item) {
  const category = itemCategoryOf(item);
  if (category) return ITEM_CATEGORIES.find((c) => c.id === category)?.kind ?? null;
  return typeof item?.type === 'string' && item.type ? item.type : null;
}

/** The picker group each Item type's filter is worded by (`COG.ItemSetup.Group.<group>`). */
const TYPE_FILTER_GROUPS = Object.freeze({ gear: 'equipment', loot: 'loot' });

/**
 * The kind-level filters, in category order: one per setup kind that has a category. No label and no icon: the surface
 * that draws a filter words it (`itemCategoryLabel(categories[0])` for a one-category kind, else `setupKindLabel(id)`).
 * @returns {Array<{ id: string, categories: string[] }>}
 */
export function itemKindFilters() {
  const filters = [];
  for (const { id, kind } of ITEM_CATEGORIES) {
    const found = filters.find((f) => f.id === kind);
    if (found) found.categories.push(id);
    else filters.push({ id: kind, categories: [id] });
  }
  return filters;
}

/**
 * The type-level filters: one per Item type that has categories, in order. `labelKey` is the picker group of the same
 * things: `gear` reads `COG.ItemSetup.Group.equipment`, `loot` reads `COG.ItemSetup.Group.loot`.
 * @returns {Array<{ id: 'gear'|'loot', labelKey: string, categories: string[] }>}
 */
export function itemTypeFilters() {
  const filters = [];
  for (const { id, type } of ITEM_CATEGORIES) {
    const found = filters.find((f) => f.id === type);
    if (found) found.categories.push(id);
    else filters.push({ id: type, labelKey: `COG.ItemSetup.Group.${TYPE_FILTER_GROUPS[type]}`, categories: [id] });
  }
  return filters;
}

/**
 * Whether an item passes a filter id: 'all', an Item type that has categories, or a category id.
 * @param {{ type?: string, system?: object }} item
 * @param {string} filterId
 * @returns {boolean}
 */
export function matchesItemFilter(item, filterId) {
  if (filterId === 'all') return true;
  if (itemTypeFilters().some((f) => f.id === filterId)) return item?.type === filterId;
  return itemCategoryOf(item) === filterId;
}

/**
 * Split items into their categories, in `ITEM_CATEGORIES` order, keeping each item's order within its group. Empty
 * categories are left out.
 * @param {Array<object>} items
 * @returns {Array<ItemCategoryDef & {label: string, items: Array<object>, isGear: boolean}>} `label` is the localised heading
 */
export function groupItemsByCategory(items) {
  const byId = new Map();
  for (const item of items) {
    const id = itemCategoryOf(item);
    if (!id) continue;
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(item);
  }
  return ITEM_CATEGORIES.filter((c) => byId.has(c.id)).map((c) => ({ ...c, label: itemCategoryLabel(c.id), isGear: c.type === 'gear', items: byId.get(c.id) }));
}
