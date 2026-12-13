/**
 * Readying plain Gear in a fight is a Retrieve (core p. 64, Table 4: pull an item out of the Inventory into your hand or onto
 * the Hotlist). 13.2f, Question 5282 (b): on its owner's turn in a started combat, toggling plain
 * Gear to Ready records one Retrieve on the action ledger, as `pet-stow.mjs` does for a pet. With no Action left the ledger
 * asks its Rule Break confirm (Directive 2) and stamps `ruleBreak` on the slot. Outside a combat, off the owner's turn, or
 * for anything but plain Gear, nothing is spent. An item in one of its owner's hotlist slots is already retrieved (p. 64: into
 * your hand or onto the Hotlist), so readying it is free from anywhere (the human, 2026-12-13: the Hotlist is fast access).
 */
import { isPlainGear } from '../../utils/gear/item-category.mjs';
import { COG_ACTION_TYPES } from '../combat/action-ledger.mjs';
import { isCombatantOfActor } from '../combat/combatants.mjs';
import { recordActorAction } from './actor-companions.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { isOnHotlist } from '../../utils/ui/hotlist.mjs';

const text = langText({ 'COG.PlainGear.RetrieveLabel': 'Retrieve {name}' });

/** Whether the combat is running and the actor is the combatant whose turn it is. */
function isOwnersTurn(combat, actor) {
  if (!combat || !(combat.started ?? Number(combat.round) > 0)) return false;
  const current = combat.combatant ?? combat.turns?.[combat.turn];
  return isCombatantOfActor(current, actor);
}

/**
 * Spend the Retrieve for readying `item`, when that is owed.
 * @param {Item} item plain Gear about to be readied
 * @returns {Promise<boolean>} false when the ledger's Rule Break was declined (the item is not readied)
 */
export async function spendRetrieveToReady(item) {
  const actor = item?.actor;
  if (!actor || !isPlainGear(item) || isOnHotlist(actor, item.id) || !isOwnersTurn(globalThis.game?.combat, actor)) return true;
  return recordActorAction(actor, { type: COG_ACTION_TYPES.retrieve.id, label: text('COG.PlainGear.RetrieveLabel', { name: item.name }) });
}
