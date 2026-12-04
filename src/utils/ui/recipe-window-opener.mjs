/**
 * The seam that opens the Recipe window (and the guided recipe creator) from the item sheet's recipe book part and from the crafting app: `hooks/ready.mjs`
 * sets the function, so neither imports the window (its parts and actions would join their import cycle).
 */
import { langText } from '../lang-text.mjs';

const text = langText({
  'COG.RecipeBook.NoWindow': 'The recipe window is not available.',
  'COG.RecipeBook.NoCreator': 'The recipe creator is not available.'
});

let opener = null;
let creatorOpener = null;

/**
 * Set the function that opens the Recipe window (`hooks/ready.mjs`). Null clears it.
 * @param {((book: object, recipeId: string, options: { reader?: object|null }) => (Promise<unknown>|unknown))|null} fn
 */
export function setRecipeWindowOpener(fn) {
  opener = typeof fn === 'function' ? fn : null;
}

/**
 * Open the Recipe window on one recipe of a book. With no opener set it warns and returns null.
 * @param {object} book a recipe book Item, or an item-builder draft of one
 * @param {string} recipeId the recipe's id, or `#<index>` while its id is blank
 * @param {{ reader?: object|null }} [options] `reader` is the crawler whose Skills the recipe's gate reads (the crafting app passes its crafter); without it the window reads the viewing user's own character
 * @returns {Promise<unknown|null>} what the opener returns (the window; null when the recipe is not one this reader may see)
 */
export async function openRecipeWindow(book, recipeId, { reader } = {}) {
  if (!opener) {
    globalThis.ui?.notifications?.warn?.(text('COG.RecipeBook.NoWindow'));
    return null;
  }
  return opener(book, recipeId, { reader });
}

/**
 * Set the function that opens the guided recipe creator (`hooks/ready.mjs`). Null clears it.
 * @param {((book: object, options: { seed?: object, onAdded?: Function }) => (Promise<unknown>|unknown))|null} fn
 */
export function setRecipeCreatorOpener(fn) {
  creatorOpener = typeof fn === 'function' ? fn : null;
}

/**
 * Open the guided recipe creator on a book. With no opener set it warns and returns null.
 * @param {object} book a recipe book Item, or an item-builder draft of one
 * @param {{ seed?: object, onAdded?: (id: string) => unknown }} [options] `seed` is a partial blueprint draft spec the creator
 *   starts from; `onAdded` runs with the stored id once the recipe is added to the book
 * @returns {Promise<unknown|null>} what the opener returns (the window)
 */
export async function openRecipeCreator(book, { seed, onAdded } = {}) {
  if (!creatorOpener) {
    globalThis.ui?.notifications?.warn?.(text('COG.RecipeBook.NoCreator'));
    return null;
  }
  return creatorOpener(book, onAdded ? { seed, onAdded } : { seed });
}
