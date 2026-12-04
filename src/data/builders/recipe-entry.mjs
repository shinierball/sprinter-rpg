/**
 * src/data/builders/recipe-entry.mjs
 * The recipe entry a blueprint draft makes (Principle 3: a pure compiler, no window, no write). The draft spec is
 * compiled through `buildPayload('loot', …)`, so the identifier, the template ids and every blueprint default come from
 * the one builder, then read as the recipe entry a book stores.
 */
import { DEFAULT_ICONS, buildPayload } from './item-payload.mjs';
import { BLUEPRINT_LOOT_TYPE } from '../../models/items/loot-model.mjs';
import { recipeEntryFromBlueprint } from '../../utils/crafting/recipe-book.mjs';

/**
 * A recipe picture equal to the loot default is stored blank (the book's list draws its own icon).
 * @param {{ img?: string }} entry mutated
 * @returns {object} the entry
 */
export function blankDefaultRecipeImg(entry) {
  if (entry && entry.img === DEFAULT_ICONS.loot) entry.img = '';
  return entry;
}

/**
 * The recipe entry a blueprint draft spec makes.
 * @param {{ name?: string, img?: string, system?: object }} spec a loot spec; `system.lootType` is forced to `blueprint`
 * @param {{ taken?: Iterable<string>, warnings?: object[], defaultName?: string }} [options]
 *   `taken`: the book's ids (the new id is made unique among them); `defaultName`: the name of a spec with a blank one
 * @returns {{ id: string, name: string, img: string, identifier: string, tags: string[], description: string, blueprint: object }}
 */
export function buildRecipeEntry(spec, { taken = [], warnings = [], defaultName = '' } = {}) {
  const typed = typeof spec?.name === 'string' && spec.name.trim();
  const named = typed ? spec.name : defaultName;
  const input = {
    ...structuredClone(spec ?? {}),
    ...(named ? { name: named } : {}),
    system: { ...structuredClone(spec?.system ?? {}), lootType: BLUEPRINT_LOOT_TYPE }
  };
  const payload = buildPayload('loot', input, { warnings });
  return blankDefaultRecipeImg(recipeEntryFromBlueprint(payload, { taken }));
}
