/**
 * src/data/builders/recipe-creator-pages.mjs
 * The guided recipe creator's pages: data, `{ id, icon, parts, labelKey, hintKey }` as the item builder's lists are. Each
 * part is on one page only. Basics reuses the Recipe window's header and description and the item sheet's tag part; the
 * other pages are the creator's own wrappers around slices of the sheet's blueprint markup. Pure: no Foundry, no window.
 */
import { pageOf } from './item-builder-pages.mjs';

const GROUP = 'RecipeCreator.Page';

export const RECIPE_CREATOR_PAGES = Object.freeze([
  pageOf('basics', 'fa-pen', ['recipeHeader', 'tags', 'description'], GROUP),
  pageOf('makes', 'fa-hammer', ['rcMakes'], GROUP),
  pageOf('needs', 'fa-table', ['rcNeeds'], GROUP),
  pageOf('materials', 'fa-boxes-stacked', ['rcMaterials'], GROUP),
  pageOf('enchantments', 'fa-wand-magic-sparkles', ['rcEnchantments'], GROUP),
  pageOf('review', 'fa-clipboard-check', ['rcReview'], GROUP)
]);
