/**
 * The recipe book part's actions and drops. Every handler runs with `this` = the item sheet (or the item builder window);
 * a row names its recipe with `data-recipe-id` (the recipe's id, or `#<index>` while a stored id is blank).
 */
import { COGCraftingApp, craftingContextFor } from '../../apps/crafting-app.mjs';
import { copyRecipeOut, dropBlueprintOnBook, dropRecipeOnBook, removeRecipe, setRecipeVisibility } from '../../documents/item/recipe-books.mjs';
import { isBlueprintLootType } from '../../models/items/loot-model.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { recipeKeyOf } from '../../utils/crafting/recipe-book.mjs';
import { isPublicRecipe, recipeView } from '../../utils/crafting/recipe-visibility.mjs';
import { requirementSubject } from '../../utils/character/requirements.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { openRecipeCreator, openRecipeWindow } from '../../utils/ui/recipe-window-opener.mjs';
import { resolveDropDocument } from './drop-routing.mjs';
import { askRecipeReader } from './recipe-reader-dialog.mjs';

const text = langText({
  'COG.RecipeBook.DeleteTitle': 'Delete Recipe',
  'COG.RecipeBook.DeleteMessage': 'Delete the recipe "{name}" from {book}? It cannot be undone.',
  'COG.RecipeBook.RemoveLooseTitle': 'Remove the loose blueprint?',
  'COG.RecipeBook.RemoveLooseMessage': '"{name}" is now a recipe in {book}. Remove the loose blueprint from {actor}?',
  'COG.RecipeBook.CopyOutHiddenTitle': 'Copy out a hidden recipe?',
  'COG.RecipeBook.CopyOutHiddenMessage': '"{name}" is kept from some players. The loose blueprint is visible to everyone who can see it. Copy it out?',
  'COG.RecipeBook.CopyOutBreakTitle': 'Copy out as a Rule Break',
  'COG.RecipeBook.CopyOutBreakMessage': 'You no longer have {gate}. Copy it out anyway as a Rule Break?',
  'COG.CraftApp.NoCrawlerForBlueprint': 'No crawler of yours holds this book, so there is nobody to craft.'
});

/** The actions that use a recipe rather than edit the book: a draft has neither. */
export const RECIPE_BOOK_USE_ACTIONS = Object.freeze(['craftRecipe', 'copyRecipeOut']);

const confirmDialog = async (title, message) => Boolean(await globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
  window: { title },
  content: `<p>${escapeAttr(message)}</p>`,
  modal: true
}));

/** The recipe key on a row control or its row. */
const recipeIdOf = (target) => target?.dataset?.recipeId || target?.closest?.('[data-recipe-id]')?.dataset?.recipeId || '';

/** The stored recipe a row key names (an id, or `#<index>` for a blank id), or null. */
const entryOf = (book, key) => {
  const recipes = Array.isArray(book?.system?.book?.recipes) ? book.system.book.recipes : [];
  return recipes.find((r, i) => recipeKeyOf(r, i) === key) ?? null;
};

/**
 * What copying a recipe out of its book first asks (Questions 2815 a, 2818 a): the GM confirms a recipe that is not public,
 * because the loose blueprint is ungated; a player whose assigned character has read a gated recipe but no longer meets its
 * gate is asked a Rule Break; a player who meets the gate, or any public recipe, is asked nothing.
 * @returns {'gm'|'ruleBreak'|null}
 */
function copyOutPrompt(entry) {
  const user = globalThis.game?.user;
  if (isPublicRecipe(entry)) return null;
  if (user?.isGM) return 'gm';
  const reader = user?.character ?? null;
  const view = recipeView(entry, { reader, readers: reader ? requirementSubject(reader) : undefined });
  return view.gated && !view.usable ? 'ruleBreak' : null;
}

export const RECIPE_BOOK_ACTIONS = {
  /** Open the guided recipe creator on this book; the recipe is added only when the author adds it. */
  async newRecipe() {
    if (!this.isEditable) return;
    await openRecipeCreator(this.item);
  },

  /** Open one recipe in the Recipe window. */
  async editRecipe(event, target) {
    if (!this.isEditable) return;
    await openRecipeWindow(this.item, recipeIdOf(target));
  },

  /** Open the crafting app on one recipe of this book, for the crawler (or the user's crawler in the space) that holds it. */
  craftRecipe(event, target) {
    const recipeId = recipeIdOf(target);
    const { crawler, space } = craftingContextFor(this.item);
    if (!crawler) {
      globalThis.ui?.notifications?.warn?.(text('COG.CraftApp.NoCrawlerForBlueprint'));
      return;
    }
    COGCraftingApp.open({ crawler, space, blueprint: { book: this.item, recipeId } });
  },

  /** Make a loose blueprint of one recipe, on the book's actor (a GM may also do it for a world book). */
  async copyRecipeOut(event, target) {
    if (!this.isEditable) return;
    const key = recipeIdOf(target);
    const entry = entryOf(this.item, key);
    const prompt = entry ? copyOutPrompt(entry) : null;
    if (prompt === 'gm') {
      if (!(await confirmDialog(text('COG.RecipeBook.CopyOutHiddenTitle'), text('COG.RecipeBook.CopyOutHiddenMessage', { name: entry.name })))) return;
    } else if (prompt === 'ruleBreak') {
      const gate = recipeView(entry, {}).gateLines.join(', ');
      const answer = await confirmRuleBreak({ title: text('COG.RecipeBook.CopyOutBreakTitle'), message: text('COG.RecipeBook.CopyOutBreakMessage', { gate }) });
      if (!answer.confirmed) return;
      await copyRecipeOut(this.item, key, { ruleBreak: true });
      return;
    }
    await copyRecipeOut(this.item, key);
  },

  /** The GM hides a recipe from players, or shows it again. */
  async toggleRecipeHidden(event, target) {
    if (!globalThis.game?.user?.isGM) return;
    const key = recipeIdOf(target);
    const entry = entryOf(this.item, key);
    if (entry) await setRecipeVisibility(this.item, key, { hidden: entry.visibility?.hidden !== true });
  },

  /** The GM asks who may read a recipe: one Skill at a minimum Rank, or no Skill. */
  async editRecipeReader(event, target) {
    if (!globalThis.game?.user?.isGM) return;
    const key = recipeIdOf(target);
    const entry = entryOf(this.item, key);
    if (!entry) return;
    const answer = await askRecipeReader(entry);
    if (!answer) return;
    const patch = {};
    if (answer.requires) patch.requires = answer.requires;
    if (answer.forget) patch.seenBy = [];
    if (Object.keys(patch).length) await setRecipeVisibility(this.item, key, patch);
  },

  /** Delete one recipe, after a confirm. */
  async deleteRecipe(event, target) {
    if (!this.isEditable) return;
    const key = recipeIdOf(target);
    const entry = entryOf(this.item, key);
    if (!entry) return;
    const message = text('COG.RecipeBook.DeleteMessage', { name: entry.name, book: this.item.name });
    if (!(await confirmDialog(text('COG.RecipeBook.DeleteTitle'), message))) return;
    await removeRecipe(this.item, key);
  },

  /** Search box: hide the rows (and groups) whose name lacks the text, and show "shown / total" while it is set. */
  filterBookRecipes(event, target) {
    const root = target.closest?.('.cog-recipe-book');
    if (!root) return;
    const needle = String(target.value ?? '').trim().toLowerCase();
    let shown = 0;
    const rows = [...root.querySelectorAll('[data-recipe-row]')];
    for (const row of rows) {
      const match = !needle || String(row.dataset.recipeName ?? '').toLowerCase().includes(needle);
      row.hidden = !match;
      if (match) shown++;
    }
    for (const group of root.querySelectorAll('[data-recipe-group]')) group.hidden = ![...group.querySelectorAll('[data-recipe-row]')].some((row) => !row.hidden);
    const badge = root.querySelector('[data-recipe-count]');
    if (badge) badge.textContent = needle ? `${shown} / ${rows.length}` : String(rows.length);
  }
};

/**
 * The drag data of a recipe row: `{ sprinterRecipe: { bookUuid, recipeId } }` (no `type` key). Null when the drag did not
 * start on a recipe row.
 */
export function recipeDragData(book, event) {
  const recipeId = recipeIdOf(event?.currentTarget ?? event?.target);
  return recipeId && book?.uuid ? { sprinterRecipe: { bookUuid: book.uuid, recipeId } } : null;
}

/**
 * A drop on a recipe book. A recipe dragged from a book copies in; a loose blueprint loot item copies in and, when it is an
 * item of the same actor, the owner is asked whether to remove it. Anything else is `undefined`: not a recipe-book drop,
 * the sheet continues with its own routing.
 * @param {Item} book
 * @param {DragEvent} event
 * @param {{ editable?: boolean }} [options]
 */
export async function dropOnRecipeBook(book, event, { editable } = {}) {
  const TE = globalThis.foundry?.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
  const data = TE?.getDragEventData?.(event);
  if (data?.sprinterRecipe) return editable ? dropRecipeOnBook(book, data.sprinterRecipe) : null;
  const doc = await resolveDropDocument(event);
  if (doc?.documentName !== 'Item' || doc.type !== 'loot' || !isBlueprintLootType(doc.system?.lootType)) return undefined;
  if (!editable) return null;
  const confirm = () => confirmDialog(
    text('COG.RecipeBook.RemoveLooseTitle'),
    text('COG.RecipeBook.RemoveLooseMessage', { name: doc.name, book: book.name, actor: book.parent?.name ?? '' })
  );
  return dropBlueprintOnBook(book, doc, { confirm });
}
