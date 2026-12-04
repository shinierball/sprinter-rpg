/**
 * Delete an owned item the way the sheet's delete control does: a part of a changed transformation asks its cure-window
 * Rule Break first, a debuff the GM hid asks a player a Rule Break, and any hotlist or buff slot that held the item is cleared.
 * The sheet's `deleteItem` and the effects panel's dismiss both end here. A container that holds items asks what happens
 * to them: empty it into the inventory, or delete it and everything in it (12.36).
 */
import { confirmTransformDelete } from './transformations.mjs';
import { confirmMaskedRemoval } from './masked-debuff-rule-break.mjs';
import { slotReferencesTo } from '../../utils/ui/slot-references.mjs';
import { contentsOf } from '../../utils/gear/containers.mjs';
import { confirmContainerDelete, emptyContainer } from '../item/container-moves.mjs';

/**
 * @param {Actor} actor the owner
 * @param {Item} item the owned item
 * @returns {Promise<boolean>} false when a Rule Break was declined and nothing was deleted
 */
export async function deleteOwnedItem(actor, item) {
  if (!(await confirmTransformDelete(actor, item))) return false;
  if (!(await confirmMaskedRemoval(actor, item))) return false;
  return deleteContainerOrItem(actor, item);
}

/**
 * The delete (12.36): an item that holds nothing is deleted as any item; a container that holds items
 * asks, then either moves its direct contents up one level and is deleted, or is deleted with everything in it.
 */
async function deleteContainerOrItem(actor, item) {
  const answer = await confirmContainerDelete(actor, item);
  if (!answer) return false;
  if (answer === 'all') {
    const doomed = [item, ...contentsOf(item, { deep: true })];
    const updates = {};
    for (const member of doomed) Object.assign(updates, slotReferencesTo(actor, member));
    if (Object.keys(updates).length) await actor.update(updates);
    await actor.deleteEmbeddedDocuments('Item', doomed.map((member) => member.id));
    return true;
  }
  await emptyContainer(item);
  const updates = slotReferencesTo(actor, item);
  if (Object.keys(updates).length) await actor.update(updates);
  await item.delete();
  return true;
}
