/**
 * What a blueprint names as the item it makes (`system.blueprint.output`), and what a recipe written from a plain Gear item
 * starts as (13.2g, Question 5283 b). Pure.
 */
import { itemIdentifier } from '../identifier.mjs';
import { potionSourceUuid } from './potion-recipe.mjs';

/**
 * The output a drop, a pick or a written recipe stores: `{ uuid, identifier, name }`.
 * @param {{ uuid?: string, name?: string }} item
 * @param {string} [uuid] the uuid to store; the item's own when omitted
 * @returns {{ uuid: string, identifier: string, name: string }}
 */
export function blueprintOutputOf(item, uuid = item?.uuid) {
  return { uuid: String(uuid ?? ''), identifier: itemIdentifier(item), name: String(item?.name) };
}

/**
 * The blueprint draft spec a recipe for this item starts as, for `openRecipeCreator(book, { seed })`: item mode, one made, the
 * item as the output (its compendium or world source when it has one, else itself). Size, skills and tables are the author's.
 * @param {{ name?: string, img?: string, uuid?: string, _stats?: object }} item
 * @returns {{ name: string, img?: string, system: { lootType: 'blueprint', blueprint: object } }}
 */
export function gearRecipeSeed(item) {
  const img = typeof item?.img === 'string' ? item.img.trim() : '';
  return {
    name: String(item?.name ?? ''),
    ...(img ? { img } : {}),
    system: {
      lootType: 'blueprint',
      blueprint: { mode: 'item', quantity: 1, output: blueprintOutputOf(item, potionSourceUuid(item).uuid) }
    }
  };
}
