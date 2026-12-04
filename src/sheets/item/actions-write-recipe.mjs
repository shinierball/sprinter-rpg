/**
 * The potion sheet's Write recipe action (core p. 184, Alchemy Rank 15). Runs with `this` = the item sheet.
 */
import { writeRecipe } from '../../documents/item/write-recipe.mjs';

/** The one action that uses the item rather than edits it: a draft has none. */
export const WRITE_RECIPE_USE_ACTIONS = Object.freeze(['writeRecipe']);

export const WRITE_RECIPE_ACTIONS = {
  /** Write this potion's recipe into one of the crawler's recipe books, through the guided recipe creator. */
  async writeRecipe() {
    await writeRecipe(this.item);
  }
};
