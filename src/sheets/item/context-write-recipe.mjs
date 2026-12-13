/**
 * The Write recipe button: on a potion the user's crawler holds (core p. 184), and (13.2g) on plain Gear
 * the user's crawler holds. Never shown on a draft.
 */
import { canWriteRecipe, canWriteGearRecipe } from '../../documents/item/write-recipe.mjs';
import { WRITE_RECIPE_RANK } from '../../utils/crafting/potion-recipe.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.WriteRecipe.Button': 'Write recipe',
  'COG.WriteRecipe.Hint': 'Write this potion\'s recipe into one of your recipe books (Alchemy Rank {need}).',
  'COG.PlainGear.WriteRecipeHint': 'Write a recipe that makes this item into one of your recipe books.'
});

/**
 * Set `context.writeRecipe` to the button's words, or null when the button is not shown.
 * @param {object} context the item sheet context (`isDraft` already set by a draft window)
 * @param {object} item
 */
export function buildWriteRecipeContext(context, item) {
  context.writeRecipe = null;
  if (context.isDraft) return;
  if (canWriteRecipe(item)) {
    context.writeRecipe = { label: text('COG.WriteRecipe.Button'), hint: text('COG.WriteRecipe.Hint', { need: WRITE_RECIPE_RANK }) };
  } else if (canWriteGearRecipe(item)) {
    context.writeRecipe = { label: text('COG.WriteRecipe.Button'), hint: text('COG.PlainGear.WriteRecipeHint') };
  }
}
