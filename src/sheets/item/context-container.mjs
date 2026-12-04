/**
 * The container item sheet's read-only Contents readout (12.36): what a container on an actor holds directly, each with
 * its quantity, an open-sheet link and a take-out button. Off an actor a container holds nothing, and says so.
 */
import { isContainer, contentsOf } from '../../utils/gear/containers.mjs';

/**
 * @param {object} context the item sheet's context
 * @param {Item} item
 */
export function buildContainerContext(context, item) {
  if (!isContainer(item)) return;
  const onActor = item.parent?.documentName === 'Actor';
  const rows = onActor
    ? contentsOf(item).map((held) => ({ id: held.id, name: held.name, img: held.img, quantity: Number(held.system?.quantity) || 1 }))
    : [];
  context.containerContents = { onActor, rows, hasRows: rows.length > 0, canTakeOut: Boolean(item.isOwner) };
}
