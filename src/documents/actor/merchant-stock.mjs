/**
 * What a merchant has for sale and what a crawler can sell it: unequipped gear and loot, never a GM-only box template.
 */
import { isInventoryItem } from '../../utils/document-types.mjs';
import { isGmOnlyItem } from './gm-only-items.mjs';
import { isJunkItem } from '../../utils/tag/tag-mechanics.mjs';
import { merchantConfig, merchantPurse } from '../../data/rules/merchant-rules.mjs';
import { belongsToTransformation } from '../../utils/character/transform-rules.mjs';
import { itemGoldValue, itemValueBreakdown } from '../item/item-value.mjs';
import { isValueSet } from '../../utils/value/appraise.mjs';
import { containerOf } from '../../utils/gear/containers.mjs';

/** Whether an item sits inside a container (12.36): it trades with its container, never on its own. */
const isHeld = (item) => Boolean(containerOf(item));

/** Whether an item is worn gear: a physical fact, so it is never stock and never sold. */
export function isWornGear(item) {
  return item?.type === 'gear' && item.system?.equipped === true;
}

/** Whether an item (document or plain data) is stock: an inventory item with units left, not equipped, not GM-only. */
export function isStockItem(item) {
  if (!isInventoryItem(item) || isGmOnlyItem(item)) return false;
  if (isWornGear(item) || isHeld(item)) return false;
  return Number(item.system?.quantity) > 0;
}

/**
 * Whether a crawler's item can be sold to a merchant: an inventory item with units left that is not equipped, not Misc. Junk
 * (junk sells as its own line), not a GM-only box template and not part of a transformation (moving it would undo its owner's change).
 */
export function isSellableItem(item) {
  if (!isInventoryItem(item) || isGmOnlyItem(item) || isJunkItem(item) || belongsToTransformation(item)) return false;
  if (isWornGear(item) || isHeld(item)) return false;
  return Number(item.system?.quantity) > 0;
}

/**
 * The plain data a price is worked out from (`quoteTrade`, `askingPrice`, `offerPrice`). `value` is the item's worth
 * (`itemGoldValue`, the one reader) and the entry carries `partial` (the worth is automatic and some effects could not be
 * priced) and `unpriced` (their labels) for the GM's "Partial" chip.
 */
export function tradeEntry(item) {
  const whole = (raw) => Math.max(0, Math.trunc(Number(raw)) || 0);
  const entry = {
    id: item.id,
    name: String(item.name ?? ''),
    img: String(item.img ?? ''),
    value: whole(item.system?.value),
    minPrice: whole(item.system?.minPrice),
    quantity: whole(item.system?.quantity),
    junk: isJunkItem(item)
  };
  const unpriced = isValueSet(item.system) ? [] : itemValueBreakdown(item).unpriced.map((u) => u.label || u.source);
  return { ...entry, value: whole(itemGoldValue(item)), partial: unpriced.length > 0, unpriced };
}

/** World time in seconds: the clock the purse's day boundary reads. */
export const worldNow = () => Math.max(0, Math.trunc(Number(globalThis.game?.time?.worldTime)) || 0);

/** What a merchant can pay now: its purse refilled when a day has ended, or null when it tracks none. */
export function purseOf(merchant, cfg = merchantConfig(merchant)) {
  return cfg?.tracksPurse ? merchantPurse(cfg, merchant.system?.currency?.gold, worldNow()) : null;
}

/**
 * Switching a merchant on starts it tracking a purse (Question 2951: on by default for a newly
 * enabled merchant). Called from `COGActor#_preUpdate`: writes into `changes`, unless the update names `tracksPurse` itself.
 * @param {Actor} actor
 * @param {object} changes the update, nested or with dotted keys
 */
export function trackPurseOnEnable(actor, changes) {
  if (actor?.type !== 'npc' || !changes || typeof changes !== 'object') return;
  const nested = changes.system?.merchant;
  const turnedOn = (nested?.enabled ?? changes['system.merchant.enabled']) === true;
  if (!turnedOn || actor.system?.merchant?.enabled === true) return;
  if (nested && 'tracksPurse' in nested) return;
  if ('system.merchant.tracksPurse' in changes) return;
  if (nested) nested.tracksPurse = true;
  else changes['system.merchant.tracksPurse'] = true;
}
