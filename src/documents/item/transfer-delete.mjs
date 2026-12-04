/**
 * The delete half of an item transfer: the copy is created on the target actor first, then the originals are deleted from
 * the source actor, through the actor delete hooks (an equipped aura item ends its aura there). A user who cannot delete
 * from the source asks the GM through the relay, with the list of ids (a container and everything in it go as one request).
 * With no GM connected the copy stays on the source.
 */
import { registerRelayAction, requestRelay, isNoGmReason } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { isGmOnlyItem } from '../actor/gm-only-items.mjs';

const ITEM_TRANSFER_RELAY = 'transferItemDelete';

/** The ids a request names: `itemIds`, or the single `itemId` of an older sender. */
const idsOf = (payload) => (Array.isArray(payload?.itemIds) ? payload.itemIds : [payload?.itemId]).filter((id) => typeof id === 'string' && id);

function resolveRequest(payload) {
  const source = resolveActorByUuid(payload?.sourceActorUuid);
  const target = resolveActorByUuid(payload?.targetActorUuid);
  const ids = idsOf(payload);
  const items = ids.map((id) => source?.items?.get(id));
  return source && target && ids.length && items.every(Boolean) ? { source, target, items, ids } : null;
}

registerRelayAction(ITEM_TRANSFER_RELAY, {
  authorize(payload, user) {
    const req = resolveRequest(payload);
    if (!req) return false;
    if (user?.isGM) return true;
    if (req.items.some(isGmOnlyItem)) return false;
    return Boolean(req.target.testUserPermission?.(user, 'OWNER') && req.source.testUserPermission?.(user, 'OWNER'));
  },
  async apply(payload) {
    const req = resolveRequest(payload);
    if (!req) throw new Error('Item transfer: the source item no longer exists.');
    await req.source.deleteEmbeddedDocuments('Item', req.ids);
    return true;
  }
});

/**
 * Delete the originals of an item transfer from `source`.
 * @param {Actor} source the actor the items were on
 * @param {Actor} target the actor that now holds the copies
 * @param {Item[]} items the originals (the dragged item, or a container tree, root first)
 * @returns {Promise<boolean>} true when they were deleted
 */
export async function deleteTransferredItems(source, target, items) {
  const payload = { sourceActorUuid: source.uuid, targetActorUuid: target.uuid, itemIds: items.map((item) => item.id) };
  const res = await requestRelay(ITEM_TRANSFER_RELAY, payload, { direct: Boolean(source.isOwner) });
  if (!res.ok) {
    if (!isNoGmReason(res.reason)) {
      globalThis.ui?.notifications?.warn(`Sprinter RPG | Could not remove "${items[0]?.name}" from ${source.name}; the copy was left on the source.`);
    }
    return false;
  }
  return true;
}
