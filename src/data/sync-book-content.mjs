import { ITEM_FIELD_ORIGINS, fieldOriginOf } from '../models/items/field-origins.mjs';
import { ITEM_STATE_TAGS } from '../utils/tag/tag-mechanics.mjs';
import { grantedByOf } from '../utils/character/race-class-flags.mjs';
import { GRANT_SYSTEM } from './race-class-grants.mjs';

/**
 * What the compendium sync writes onto an item that a crawler or the world already owns: the book's fields, and nothing
 * the owner has changed by playing (`ITEM_FIELD_ORIGINS` says which is which). Pure: no Foundry globals, no writes.
 */

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const asArray = (v) => (Array.isArray(v) ? v : []);
const clone = (v) => structuredClone(v);
const textOf = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * The stored form of a document's `system`: a live document gives its source (never a prepared model, whose derived
 * values and Sets must not reach an update), the plain objects an import writes give themselves.
 * @param {object} doc an item document, an item's data, or a catalog entry
 * @returns {object}
 */
export function sourceSystemOf(doc) {
  return doc?._source?.system ?? doc?.system?.toObject?.() ?? doc?.system ?? {};
}

/** The `system` keys a race or class grant row sets on the skill or spell it grants (derived from `GRANT_SYSTEM`, never listed). */
const grantKeysByType = new Map();
function grantOverrideKeys(type) {
  if (!grantKeysByType.has(type)) {
    const build = GRANT_SYSTEM[type];
    grantKeysByType.set(type, new Set(typeof build === 'function' ? Object.keys(build({}, {})) : []));
  }
  return grantKeysByType.get(type);
}

/**
 * Whether an owner row stays beside the book's rows. Switch point for Question 2939: (a) an enchantment's stamped row
 * stays (Question 2916 (a)); (b) adds `|| row?.origin === 'sheet'`; (c) or a 2915-faithful answer adds
 * `|| !bookRows.some((r) => sameRow(r, row))`.
 */
function ownerRowStays(row, bookRows) {
  void bookRows;
  return Boolean(textOf(row?.enchantment));
}

/**
 * Whether an owner tag stays beside the book's tags. Switch point for Question 2939: (a) an item state tag
 * (`item.broken`, `item.destroyed`) and every tag an owner ledger entry added; a 2915-faithful answer keeps any owner tag.
 */
function ownerTagStays(tag, ledgerTags) {
  return Object.values(ITEM_STATE_TAGS).includes(tag) || ledgerTags.has(tag);
}

/** The book's recipes in the book's order, each with the owner's `visibility` for the same id, then the owner's other recipes. */
function mergeRecipes(bookRecipes, ownerRecipes) {
  const ownerById = new Map();
  for (const recipe of ownerRecipes) {
    const id = textOf(recipe?.id);
    if (id && !ownerById.has(id)) ownerById.set(id, recipe);
  }
  const bookIds = new Set(bookRecipes.map((recipe) => textOf(recipe?.id)).filter(Boolean));
  const merged = bookRecipes.map((recipe) => {
    const owned = ownerById.get(textOf(recipe?.id));
    return owned?.visibility !== undefined ? { ...clone(recipe), visibility: clone(owned.visibility) } : clone(recipe);
  });
  for (const recipe of ownerRecipes) {
    const id = textOf(recipe?.id);
    if (!id || !bookIds.has(id)) merged.push(clone(recipe));
  }
  return merged;
}

/** The tags the owner's enchantments added (every ledger entry's `tags`). */
function ledgerTagsOf(ownerSystem) {
  const tags = new Set();
  for (const entry of asArray(ownerSystem.enchantments)) for (const tag of asArray(entry?.tags)) tags.add(tag);
  return tags;
}

const valueAt = (object, path) => path.split('.').reduce((value, key) => (isObject(value) ? value[key] : undefined), object);

/** One level of the book's `system`, key by key by origin; a parent's object value recurses. */
function walk(type, bookLevel, ownerSystem, prefix, granted) {
  const out = {};
  for (const [key, value] of Object.entries(bookLevel)) {
    const path = prefix ? `${prefix}.${key}` : key;
    // A skill or spell a race or class granted keeps the values its grant row set (Question 2942 (a))
    const origin = granted && !prefix && grantOverrideKeys(type).has(key) ? 'play' : fieldOriginOf(type, path);
    switch (origin) {
      case 'book':
        out[key] = clone(value);
        break;
      case 'rows':
        if (Array.isArray(value)) {
          const owned = asArray(valueAt(ownerSystem, path));
          out[key] = [...clone(value), ...clone(owned.filter((row) => ownerRowStays(row, value)))];
        }
        break;
      case 'tags':
        if (Array.isArray(value)) {
          const ledgerTags = ledgerTagsOf(ownerSystem);
          const kept = asArray(valueAt(ownerSystem, path)).filter((tag) => typeof tag === 'string' && ownerTagStays(tag, ledgerTags));
          out[key] = [...new Set([...value, ...kept])];
        }
        break;
      case 'recipes':
        if (Array.isArray(value)) out[key] = mergeRecipes(value, asArray(valueAt(ownerSystem, path)));
        break;
      case 'parent': {
        if (!isObject(value)) break;
        const child = walk(type, value, ownerSystem, path, granted);
        if (Object.keys(child).length) out[key] = child;
        break;
      }
      default:
        // 'play' stays the owner's; an unclassified path is not written (losing a book update is recoverable, losing play state is not)
        break;
    }
  }
  return out;
}

/**
 * The update that brings an owned copy to the book's version without touching its play state. The `system` holds only
 * what is written, so Foundry's merge leaves every other key as it is.
 * @param {object} target the world or embedded item (document or data)
 * @param {object} book the compendium document, or its `{ _id, id, type, name, img, system }` stand-in
 * @param {string} type the item type
 * @returns {{ name: string, img: string, system: object }} `name` is the book's unless an enchantment renamed the item
 *   (a ledger entry's `renamedFrom`, Question 2940 (c)); `img` falls back to the target's
 */
export function bookContentUpdate(target, book, type) {
  const ownerSystem = sourceSystemOf(target);
  const renamed = asArray(ownerSystem.enchantments).some((entry) => textOf(entry?.renamedFrom));
  const update = { name: renamed ? target?.name : book?.name, img: book?.img || target?.img, system: {} };
  if (!Object.hasOwn(ITEM_FIELD_ORIGINS, type)) return update;
  update.system = walk(type, sourceSystemOf(book), ownerSystem, '', Boolean(grantedByOf(target)));
  return update;
}
