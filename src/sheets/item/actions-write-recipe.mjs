/**
 * The item sheet's Write recipe action: a potion (core p. 184, Alchemy Rank 15) or, (13.2g)
 * plain Gear. Runs with `this` = the item sheet.
 */
import { writeRecipe, writeGearRecipe, canWriteGearRecipe } from '../../documents/item/write-recipe.mjs';

/** The one action that uses the item rather than edits it: a draft has none. */
export const WRITE_RECIPE_USE_ACTIONS = Object.freeze(['writeRecipe']);

export const WRITE_RECIPE_ACTIONS = {
  /** Write this item's recipe into one of the crawler's recipe books, through the guided recipe creator. */
  async writeRecipe() {
    if (canWriteGearRecipe(this.item)) await writeGearRecipe(this.item);
    else await writeRecipe(this.item);
  }
};
