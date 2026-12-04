/**
 * Sheet-to-sheet item drops are transfers: the copy is created on the target actor, then the original is deleted
 * from the source actor. Sidebar, compendium and world-item drags have no source actor and still copy.
 * The source delete runs through the actor delete hooks (an equipped aura item ends its aura there); a user who
 * cannot delete from the source asks the GM through the relay. With no GM connected the copy stays on the source.
 */
import { belongsToTransformation } from '../../utils/character/transform-rules.mjs';
import { refuseGmOnlyItem, refuseStashedBox } from '../../documents/actor/gm-only-items.mjs';
import { deleteTransferredItems } from '../../documents/item/transfer-delete.mjs';

/** The actor a dropped item currently belongs to, or null for world / compendium items. */
function sourceActorOf(item) {
  const parent = item?.parent;
  return parent?.documentName === 'Actor' ? parent : null;
}

/** True when the dropped item is embedded on an actor other than `targetActor`. */
function isCrossActorDrop(item, targetActor) {
  const source = sourceActorOf(item);
  return Boolean(source && source.uuid !== targetActor?.uuid);
}

/** True when the dropped item is already embedded on `targetActor` (a re-sort, not a new item). */
function isOwnItem(item, targetActor) {
  const source = sourceActorOf(item);
  return Boolean(source && source.uuid === targetActor?.uuid);
}

/**
 * Whether a drop onto `targetActor` must be refused before the copy is made: a loot box going into or out of a
 * personal space (anyone), or a loot box or achievement dropped by a non-GM from anywhere but the target actor itself
 * (a compendium, the Items sidebar, another actor: awards are the GM's). Warns once.
 * @param {Item} item the dragged (source) item
 * @param {Actor} targetActor
 * @returns {boolean} true when refused
 */
export function refuseGmOnlyDrop(item, targetActor) {
  const stash = targetActor?.type === 'personal_space' || sourceActorOf(item)?.type === 'personal_space';
  if (stash && targetActor?.uuid !== sourceActorOf(item)?.uuid && refuseStashedBox(item)) return true;
  return !isOwnItem(item, targetActor) && refuseGmOnlyItem(item);
}

/**
 * Finish a transfer after the copy was created on `targetActor`. No-op for same-actor and non-actor sources.
 * @param {Item} item the dragged (source) item
 * @param {Actor} targetActor
 * @returns {Promise<boolean>} true when the source was deleted
 */
export async function completeItemTransfer(item, targetActor) {
  if (!isCrossActorDrop(item, targetActor)) return false;
  // Already moved (a container tree is deleted with its copy): nothing left to remove
  if (!sourceActorOf(item).items.has(item.id)) return false;
  // A transformation's item is copied, never moved: deleting it from the source would revert the source's change.
  if (belongsToTransformation(item)) return false;
  return deleteTransferredItems(sourceActorOf(item), targetActor, [item]);
}
