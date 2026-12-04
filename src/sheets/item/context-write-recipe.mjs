/**
 * The potion sheet's Write recipe button (core p. 184): shown on a potion the user's crawler holds, never on a draft.
 */
import { canWriteRecipe } from '../../documents/item/write-recipe.mjs';
import { WRITE_RECIPE_RANK } from '../../utils/crafting/potion-recipe.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.WriteRecipe.Button': 'Write recipe',
  'COG.WriteRecipe.Hint': 'Write this potion\'s recipe into one of your recipe books (Alchemy Rank {need}).'
});

/**
 * Set `context.writeRecipe` to the button's words, or null when the button is not shown.
 * @param {object} context the item sheet context (`isDraft` already set by a draft window)
 * @param {object} item
 */
export function buildWriteRecipeContext(context, item) {
  if (context.isDraft || !canWriteRecipe(item)) {
    context.writeRecipe = null;
    return;
  }
  context.writeRecipe = { label: text('COG.WriteRecipe.Button'), hint: text('COG.WriteRecipe.Hint', { need: WRITE_RECIPE_RANK }) };
}
