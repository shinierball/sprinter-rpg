/**
 * What one use of a loot or gear item spends: a charge, a unit of the stack, or nothing. The one reading of it, used by
 * `runUseItem` (which spends it) and by the Contingency hold (which reserves it). Pure.
 */
import { isScratchLootType } from '../../models/items/loot-model.mjs';
import { itemUsage } from '../../utils/tag/tag-mechanics.mjs';

/**
 * - `charges`: a wand, a rechargeable or multi-dose item (`charges.max > 0`, a scratch ticket's charges excepted unless it says
 *   so); `have` is the current charges alone (a stack of charged items is one pool).
 * - `quantity`: a consumable without charges; `have` is the stack (a missing quantity counts as 1).
 * - `''`: a reusable item, or a rechargeable one with no charges: a use spends nothing.
 * @param {Item} item
 * @returns {{ spends: 'charges'|'quantity'|'', have: number, quantity: number }} `quantity` is the stack whatever is spent
 */
export function itemUseSpend(item) {
  const sys = item?.system || {};
  const lootType = String(sys.lootType || '').toLowerCase().trim();
  const isScratch = isScratchLootType(lootType);
  const hasCharges = Boolean(
    (lootType === 'wand' || sys.usesCharges || sys.hasCharges || (sys.charges && Number(sys.charges.max) > 0 && !isScratch)) &&
    sys.charges && Number(sys.charges.max) > 0
  );
  const rawQty = Number(sys.quantity);
  const quantity = (sys.quantity === undefined || sys.quantity === null || !Number.isFinite(rawQty)) ? 1 : rawQty;
  if (hasCharges) return { spends: 'charges', have: Number(sys.charges.value) || 0, quantity };
  // Only a consumable without charges spends quantity; a reusable or rechargeable item never touches it.
  if (itemUsage(item) === 'consumable') return { spends: 'quantity', have: quantity, quantity };
  return { spends: '', have: 0, quantity };
}
