/**
 * The writes of a recipe book (a loot item whose `system.book.recipes` holds recipes): add, remove, copy one out as a loose
 * blueprint, and take one in from a dropped blueprint or from another book. Each write replaces the whole array in one
 * `book.update`, read fresh from the book's source, so a stale copy is never written back. `book` is an Item, or an
 * item-builder draft (both have `toObject()` and `update()`). Who may write is decided by the caller (the sheet's
 * `isEditable`); a player never reaches these on a book they do not own.
 */
import { buildPayload } from '../../data/builders/item-payload.mjs';
import { buildRecipeEntry } from '../../data/builders/recipe-entry.mjs';
import { isBlueprintLootType } from '../../models/items/loot-model.mjs';
import { blueprintSpecFromRecipe, recipeEntryFromBlueprint, recipeKeyOf, sanitizeRecipeEntry } from '../../utils/crafting/recipe-book.mjs';
import { isUnusableGateRow } from '../../utils/crafting/recipe-visibility.mjs';
import { enchantmentTemplateId, fillRecipeIds } from '../../utils/loot/outcome-defaults.mjs';
import { withRuleBreak } from '../../utils/rule-break.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.RecipeBook.NewName': 'New Recipe',
  'COG.RecipeBook.CopiedOut': '"{name}" is now a loose blueprint in {where}.',
  'COG.RecipeBook.CopiedOutWorld': 'the Items directory',
  'COG.RecipeBook.CopyOutGmOnly': 'Only the GM can copy a recipe out of a book that nobody carries.'
});

/** The recipes stored in a book, as plain data (a fresh copy). */
const storedRecipes = (book) => structuredClone(book?.toObject?.()?.system?.book?.recipes ?? []);

const idsOf = (recipes) => recipes.map((r) => String(r?.id ?? '').trim()).filter(Boolean);

/** The stored recipe a key names: its id, or `#<index>` while a stored id is blank. */
const findRecipe = (recipes, key) => recipes.find((r, i) => recipeKeyOf(r, i) === key);

/** One stored recipe by its key (an id, or `#<index>` while its id is blank), as a copy; null when there is none. */
export const storedRecipe = (book, key) => findRecipe(storedRecipes(book), key) ?? null;

/** Write the whole recipe list, filling any blank id first. */
async function writeRecipes(book, recipes) {
  fillRecipeIds(recipes);
  await book.update({ 'system.book.recipes': recipes });
}

/**
 * Append a recipe. Its id stays as given unless the book already has it (then `-2`, `-3`, as template ids do); a blank id
 * is made from its identifier or name.
 * @param {object} book
 * @param {object} entry
 * @returns {Promise<string>} the id the recipe was stored under
 */
async function addRecipe(book, entry) {
  const clean = sanitizeRecipeEntry(entry);
  const recipes = storedRecipes(book);
  clean.id = enchantmentTemplateId(clean.id || clean.identifier || clean.name, idsOf(recipes), { fallback: 'recipe' });
  recipes.push(clean);
  await writeRecipes(book, recipes);
  return clean.id;
}

/**
 * Compile a blueprint draft spec into a recipe entry (`buildRecipeEntry`; a blank name becomes "New Recipe") and append it.
 * The book's ids are read fresh, so the id is unique among what the book holds now.
 * @param {object} book an Item or an item-builder draft
 * @param {{ name?: string, img?: string, system?: object }} spec
 * @param {{ warnings?: object[] }} [options] receives the compiler's warnings
 * @returns {Promise<string>} the stored id
 */
export async function addRecipeFromSpec(book, spec, { warnings } = {}) {
  const entry = buildRecipeEntry(spec, { taken: idsOf(storedRecipes(book)), warnings, defaultName: text('COG.RecipeBook.NewName') });
  return addRecipe(book, entry);
}

/**
 * Replace the recipe stored under this key with an entry (its stored position is kept). The caller decides the entry's id. An
 * entry with no `visibility` keeps the stored recipe's.
 * @param {object} book an Item or an item-builder draft
 * @param {string} key the recipe's id, or `#<index>` while its id is blank
 * @param {object} entry
 * @returns {Promise<object|null>} the book once written, or null when it has no such recipe
 */
export async function replaceRecipe(book, key, entry) {
  const recipes = storedRecipes(book);
  const index = recipes.findIndex((r, i) => recipeKeyOf(r, i) === key);
  if (index < 0) return null;
  const clean = sanitizeRecipeEntry(entry);
  // The Recipe window rebuilds an entry from a blueprint draft, which has no `visibility`: the stored one stays
  if (!clean.visibility && recipes[index].visibility) clean.visibility = recipes[index].visibility;
  recipes[index] = clean;
  await writeRecipes(book, recipes);
  return book;
}

/**
 * Record readers on the recipes they have seen: each uuid joins its recipe's `visibility.seenBy` (no duplicates). The list is
 * read fresh, and nothing is written when every uuid is already there.
 * @param {object} book
 * @param {{ key: string, actorUuid: string }[]} additions
 * @returns {Promise<boolean>} whether anything was written
 */
export async function addRecipeSeen(book, additions) {
  const recipes = storedRecipes(book);
  let changed = false;
  for (const { key, actorUuid } of additions ?? []) {
    const recipe = findRecipe(recipes, key);
    if (!recipe || !actorUuid) continue;
    const seenBy = Array.isArray(recipe.visibility?.seenBy) ? recipe.visibility.seenBy : [];
    if (seenBy.includes(actorUuid)) continue;
    recipe.visibility = { hidden: false, requires: [], ...recipe.visibility, seenBy: [...seenBy, actorUuid] };
    changed = true;
  }
  if (changed) await writeRecipes(book, recipes);
  return changed;
}

/**
 * Change who may see one recipe (the GM only). Only the keys given change: `hidden` (a boolean), `requires` (rows, each of
 * which must be able to read as met: a kind, and for a Skill row a Skill and a Rank of 1 or more) and `seenBy` (only `[]`,
 * which forgets every reader; a reader is recorded by `addRecipeSeen`, never typed in). Anything else is refused and nothing is
 * written.
 * @param {object} book
 * @param {string} key the recipe's id, or `#<index>` while its id is blank
 * @param {{ hidden?: boolean, requires?: object[], seenBy?: string[] }} patch
 * @returns {Promise<boolean>} whether the recipe was written
 */
export async function setRecipeVisibility(book, key, patch = {}) {
  if (!globalThis.game?.user?.isGM) return false;
  const recipes = storedRecipes(book);
  const recipe = findRecipe(recipes, key);
  if (!recipe) return false;
  const next = { hidden: false, requires: [], seenBy: [], ...recipe.visibility };
  if (Object.hasOwn(patch, 'hidden')) next.hidden = patch.hidden === true;
  if (Object.hasOwn(patch, 'requires')) {
    if (!Array.isArray(patch.requires) || patch.requires.some((row) => !row || typeof row !== 'object' || isUnusableGateRow(row))) return false;
    next.requires = structuredClone(patch.requires);
  }
  if (Object.hasOwn(patch, 'seenBy')) {
    if (!Array.isArray(patch.seenBy) || patch.seenBy.length) return false;
    next.seenBy = [];
  }
  recipe.visibility = next;
  await writeRecipes(book, recipes);
  return true;
}

/**
 * Remove the recipe with this id.
 * @returns {Promise<boolean>} whether there was one
 */
export async function removeRecipe(book, id) {
  const recipes = storedRecipes(book);
  const next = recipes.filter((r, i) => recipeKeyOf(r, i) !== id);
  if (next.length === recipes.length) return false;
  await writeRecipes(book, next);
  return true;
}

/**
 * Copy one recipe out as a loose blueprint: on the book's owner (an actor), else as a world item for the GM.
 * @param {object} book
 * @param {string} id
 * @param {{ ruleBreak?: boolean }} [options] `ruleBreak`: the copy was confirmed as a Rule Break and is stamped as one
 * @returns {Promise<Item|null>} the new blueprint, or null (no such recipe, or a world book and not the GM)
 */
export async function copyRecipeOut(book, id, { ruleBreak = false } = {}) {
  const entry = findRecipe(storedRecipes(book), id);
  if (!entry) return null;
  const built = buildPayload('loot', blueprintSpecFromRecipe(entry), { warnings: [] });
  const payload = ruleBreak ? withRuleBreak(built) : built;
  const parent = book.parent ?? null;
  let created;
  if (parent) [created] = (await parent.createEmbeddedDocuments('Item', [payload])) ?? [];
  else if (globalThis.game?.user?.isGM) created = await globalThis.Item.create(payload);
  else {
    globalThis.ui?.notifications?.warn?.(text('COG.RecipeBook.CopyOutGmOnly'));
    return null;
  }
  const where = parent?.name ?? text('COG.RecipeBook.CopiedOutWorld');
  globalThis.ui?.notifications?.info?.(text('COG.RecipeBook.CopiedOut', { name: entry.name, where }));
  return created ?? null;
}

/**
 * A loose blueprint dropped on a book becomes a recipe (a copy). When the blueprint is an item of the same actor, and its
 * owner agrees, the loose item is deleted afterwards; a world or compendium blueprint is never deleted.
 * @param {object} book
 * @param {Item} item the dropped blueprint
 * @param {{ confirm?: () => Promise<boolean> }} [options] asked only for a loose item on the book's own actor
 * @returns {Promise<{ id: string, removed: boolean }|null>} null when the item is not a blueprint
 */
export async function dropBlueprintOnBook(book, item, { confirm } = {}) {
  if (item?.type !== 'loot' || !isBlueprintLootType(item.system?.lootType)) return null;
  const entry = recipeEntryFromBlueprint(item, { taken: idsOf(storedRecipes(book)) });
  const id = await addRecipe(book, entry);
  const sameActor = Boolean(item.parent) && (item.parent === book.parent || (item.parent.uuid && item.parent.uuid === book.parent?.uuid))
    && item.isOwner !== false && item.id !== book.id;
  let removed = false;
  if (sameActor && typeof confirm === 'function' && (await confirm())) {
    await item.delete();
    removed = true;
  }
  return { id, removed };
}

/**
 * A recipe dragged from another book copies into this one (its id kept unless this book has it).
 * @param {object} book
 * @param {{ bookUuid?: string, recipeId?: string }} data the `sprinterRecipe` drag data
 * @returns {Promise<string|null>} the stored id, or null (unknown book or recipe, or the recipe's own book)
 */
export async function dropRecipeOnBook(book, { bookUuid, recipeId } = {}) {
  if (!bookUuid || (book.uuid && bookUuid === book.uuid)) return null;
  const source = await globalThis.fromUuid?.(bookUuid);
  const entry = findRecipe(storedRecipes(source), recipeId);
  return entry ? addRecipe(book, entry) : null;
}
