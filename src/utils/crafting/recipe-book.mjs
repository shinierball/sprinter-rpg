/**
 * Recipe books for the crafting app (pure: no Foundry, no writes). A recipe book is a loot item whose `system.book`
 * holds recipes; each recipe carries a blueprint block. This module lists the recipes a crafter can use next to the
 * loose blueprints, gives the planner an item-shaped view of one, and groups and filters the list by crafting table type.
 */
import { CRAFT_TAGS } from '../tag/tag-mechanics.mjs';
import { isBlueprintLootType, isRecipeBookType } from '../../models/items/loot-model.mjs';
import { toStringList } from '../first-scalar.mjs';
import { enchantmentTemplateId } from '../loot/outcome-defaults.mjs';

const asArray = (v) => (Array.isArray(v) ? v : []);
const text = (v) => (typeof v === 'string' ? v.trim() : '');

/** The key of a recipe in a list: its id, or `#<index>` while the id is blank. */
export const recipeKeyOf = (entry, index) => text(entry?.id) || `#${index}`;

/** A plain copy of a stored object: the recipe keeps no live reference to the document it was read from. */
const copyOf = (v) => (v && typeof v === 'object' ? structuredClone(v) : {});

/**
 * A clean recipe entry from anything a macro, an import or a form may hand over: strings trimmed, tags read as a list, the
 * blueprint copied as given (the Item's data model validates it). `visibility` (who may see the recipe) is carried only when
 * the input has it, so a new entry takes the model's default.
 * @param {object} raw
 * @returns {{ id: string, name: string, img: string, identifier: string, tags: string[], description: string, blueprint: object, visibility?: { hidden: boolean, requires: object[], seenBy: string[] } }}
 */
export function sanitizeRecipeEntry(raw) {
  const visibility = raw?.visibility && typeof raw.visibility === 'object'
    ? { hidden: raw.visibility.hidden === true, requires: Array.isArray(raw.visibility.requires) ? structuredClone(raw.visibility.requires) : [], seenBy: [...new Set(toStringList(raw.visibility.seenBy))] }
    : null;
  return {
    id: text(raw?.id),
    name: text(raw?.name),
    img: text(raw?.img),
    identifier: text(raw?.identifier),
    tags: toStringList(raw?.tags),
    description: typeof raw?.description === 'string' ? raw.description : '',
    blueprint: copyOf(raw?.blueprint),
    ...(visibility ? { visibility } : {})
  };
}

/**
 * The recipe entry a blueprint loot item (or its source data) makes. A given `id` is kept as it is (a recipe edited in its
 * own window keeps its id); without one the id comes from the identifier or the name, made unique among `taken`.
 * @param {{ name?: string, img?: string, system?: object }} item
 * @param {{ id?: string, taken?: Iterable<string> }} [options]
 */
export function recipeEntryFromBlueprint(item, { id, taken = [] } = {}) {
  const source = typeof item?.toObject === 'function' ? item.toObject() : item;
  const system = source?.system ?? {};
  const entry = sanitizeRecipeEntry({
    name: source?.name, img: source?.img, identifier: system.identifier, tags: system.tags, description: system.description, blueprint: system.blueprint
  });
  entry.id = text(id) || enchantmentTemplateId(entry.identifier || entry.name, taken, { fallback: 'recipe' });
  return entry;
}

/**
 * The `buildPayload('loot', spec)` spec of the loose blueprint a recipe makes when it is copied out of a book.
 * @param {object} entry a recipe entry
 */
export function blueprintSpecFromRecipe(entry) {
  const clean = sanitizeRecipeEntry(entry);
  return {
    name: clean.name,
    ...(clean.img ? { img: clean.img } : {}),
    system: { lootType: 'blueprint', quantity: 1, identifier: clean.identifier, tags: clean.tags, description: clean.description, blueprint: clean.blueprint }
  };
}

/**
 * The item-shaped view of one recipe that `planCraft` and `actor.craft` read (they take `system.blueprint`, the tags, the
 * name and the uuid). It is frozen and never written: crafting does not spend the blueprint. Its uuid is the book's.
 * @param {object} book the recipe book item
 * @param {object} entry one of `book.system.book.recipes`
 * @returns {object}
 */
export function recipeAsBlueprint(book, entry) {
  const system = Object.freeze({
    lootType: 'blueprint',
    identifier: entry?.identifier ?? '',
    tags: asArray(entry?.tags),
    description: entry?.description ?? '',
    blueprint: entry?.blueprint ?? {}
  });
  return Object.freeze({
    id: entry?.id ?? '',
    recipeId: entry?.id ?? '',
    name: entry?.name ?? '',
    img: entry?.img ?? '',
    type: 'loot',
    uuid: book?.uuid ?? '',
    parent: book?.parent ?? null,
    book,
    system
  });
}

/**
 * The crafting table types a recipe belongs to (its discipline): the `crafting.table.<type>` tags of its `tables` query,
 * `all` first, then `any`; else the book's own discipline when set; else none.
 * @param {{ blueprint?: { tables?: object } }} entry a recipe, or any object with a `blueprint` block
 * @param {string} [bookDiscipline]
 * @returns {string[]}
 */
export function recipeDisciplines(entry, bookDiscipline = '') {
  const tables = entry?.blueprint?.tables ?? {};
  const out = [];
  for (const tag of [...asArray(tables.all), ...asArray(tables.any)]) {
    if (typeof tag === 'string' && tag.startsWith(CRAFT_TAGS.tablePrefix) && !out.includes(tag)) out.push(tag);
  }
  if (out.length) return out;
  const fallback = text(bookDiscipline);
  return fallback ? [fallback] : [];
}

/**
 * What a crafter can pick from: loose blueprints first (crawler, then space), then each book's recipes in stored order
 * (crawler books, then space books). The keys are for app state only, never stored. A book recipe row has `bookItem`
 * and `recipe`; the caller builds its item-shaped view with `recipeAsBlueprint`.
 * @param {{ crawlerItems?: Iterable<object>, spaceItems?: Iterable<object> }} sources
 * @returns {Array<{ key: string, source: 'crawler'|'space', book: { id: string, name: string }|null, bookItem: object|null, recipe: object|null, recipeId: string, item: object|null }>}
 */
export function recipeChoices({ crawlerItems = [], spaceItems = [] } = {}) {
  const sources = [['crawler', [...crawlerItems]], ['space', [...spaceItems]]];
  const loose = [];
  const fromBooks = [];
  for (const [source, items] of sources) {
    for (const item of items) {
      if (item?.type !== 'loot') continue;
      if (isBlueprintLootType(item.system?.lootType)) {
        loose.push({ key: `${source}:${item.id}`, source, book: null, bookItem: null, recipe: null, recipeId: '', item });
      } else if (isRecipeBookType(item.system?.lootType)) {
        asArray(item.system?.book?.recipes).forEach((recipe, index) => {
          const recipeId = recipeKeyOf(recipe, index);
          fromBooks.push({
            key: `${source}:${item.id}:${recipeId}`,
            source,
            book: { id: item.id, name: item.name ?? '' },
            bookItem: item,
            recipe,
            recipeId,
            item: null
          });
        });
      }
    }
  }
  return [...loose, ...fromBooks];
}

/** The name a choice shows: a book recipe's, else the loose item's. */
const choiceName = (choice) => choice?.recipe?.name ?? choice?.item?.name ?? '';

/**
 * Group choices by their first discipline, sorted by label with the group of no table last.
 * @param {Array<{ disciplines?: string[] }>} choices
 * @param {(tag: string) => string} labelOf the label of a table type tag; called with '' for the group of no table
 * @returns {Array<{ tag: string, label: string, choices: object[] }>}
 */
export function groupByDiscipline(choices, labelOf) {
  const groups = new Map();
  for (const choice of choices) {
    const tag = asArray(choice.disciplines)[0] ?? '';
    if (!groups.has(tag)) groups.set(tag, { tag, label: labelOf(tag), choices: [] });
    groups.get(tag).choices.push(choice);
  }
  return [...groups.values()].sort((a, b) => (a.tag === '') - (b.tag === '') || a.label.localeCompare(b.label));
}

/**
 * The choices whose recipe name or book name contains the text, ignoring case. Empty text returns every choice.
 * @param {Array<object>} choices
 * @param {string} filter
 */
export function filterRecipes(choices, filter) {
  const needle = text(filter).toLowerCase();
  if (!needle) return choices;
  return choices.filter((c) => choiceName(c).toLowerCase().includes(needle) || (c.book?.name ?? '').toLowerCase().includes(needle));
}
