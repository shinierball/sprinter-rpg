/**
 * Writes of an item's history record (`src/utils/item-history/`): the holder stamp at creation, one use, one stack merge.
 */
import { isInventoryItem } from '../../utils/document-types.mjs';
import { itemHistoryOf, historyUpdate, historyAfterUse, historyAfterMerge, withNewHolder, withHolderIfUnrecorded } from '../../utils/item-history/item-history.mjs';

const worldTime = () => Number(globalThis.game?.time?.worldTime) || 0;

/**
 * `preCreateItem` handler: an inventory item created on an actor records that actor as its holder (the one choke point
 * for drops, trades, loot and gifts). Returns nothing: a `false` from a preCreate listener would cancel the create.
 * @param {Item} item the item being created
 */
export function stampHolderOnCreate(item) {
  try {
    const actor = item?.parent;
    if (actor?.documentName !== 'Actor' || !isInventoryItem(item)) return;
    const incoming = { flags: item.flags };
    const stamped = withNewHolder(incoming, actor, worldTime());
    if (stamped === incoming) return;
    item.updateSource(historyUpdate(itemHistoryOf(stamped)));
  } catch (err) {
    console.warn('Sprinter RPG | could not record the holder of a new item', err);
  }
}

/**
 * One use of an item, recorded after it went ahead. The item may be gone by now (a used-up consumable): nothing is written.
 * @param {Item} item
 * @param {{ kind: 'use'|'attack', actor?: Actor, ruleBreak?: boolean }} use
 */
export async function recordItemUse(item, { kind, actor, ruleBreak = false }) {
  try {
    if (!isInventoryItem(item) || (item.parent?.items && !item.parent.items.get(item.id))) return;
    const record = historyAfterUse(itemHistoryOf(item), { at: worldTime(), by: (actor ?? item.parent)?.name ?? '', kind, ruleBreak });
    await item.update(historyUpdate(record));
  } catch (err) {
    console.warn('Sprinter RPG | could not record the use of an item', err);
  }
}

/**
 * `data` (the creation data of a copy of `item`) stamped with the giver when `item` sits on an actor and has no record.
 * The drop path calls it before the create so the first move of an item from before the release names who gave it.
 */
export function withGiverStamp(data, item) {
  const giver = item?.parent?.documentName === 'Actor' ? item.parent : null;
  return giver && isInventoryItem(item) ? withHolderIfUnrecorded(data, giver) : data;
}

/**
 * The update of an existing stack that a dropped copy of `item` merges into: the stack's record gains the incoming
 * owners. The caller spreads it into its own update.
 */
export function mergeHistoryUpdate(stack, item) {
  const incoming = withGiverStamp(item.toObject?.() ?? item, item);
  return historyUpdate(historyAfterMerge(itemHistoryOf(stack), itemHistoryOf(incoming), worldTime()));
}
