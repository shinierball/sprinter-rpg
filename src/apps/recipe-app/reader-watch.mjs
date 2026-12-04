/**
 * Redraw an open surface that shows recipes (a recipe book sheet, the crafting app, the Recipe window) when what its reader
 * can see changes: a Skill or Spell of the reader's crawler is updated, created or deleted (a gated recipe judges those), or
 * one of the watched books changes. It only calls back; it writes nothing.
 */
import { isRankedItem } from '../../utils/document-types.mjs';

/**
 * @param {{ reader: () => object|null, books?: () => Iterable<string>, onChange: () => void }} options `reader` is the crawler
 *   whose Skills a gate reads and `books` the ids of the recipe books to follow; both are read on each change, so a changed
 *   crafter or space is followed
 * @returns {() => void} stops the watch
 */
export function watchRecipeReader({ reader, books = () => [], onChange }) {
  const onItemChange = (item) => {
    const actor = reader();
    const readerId = actor?.id;
    const ownsSkill = isRankedItem(item) && Boolean(readerId) && item?.parent?.id === readerId;
    if (ownsSkill || (item?.id && new Set(books()).has(item.id))) onChange();
  };
  const events = ['updateItem', 'createItem', 'deleteItem'];
  for (const event of events) globalThis.Hooks.on(event, onItemChange);
  return () => { for (const event of events) globalThis.Hooks.off(event, onItemChange); };
}
