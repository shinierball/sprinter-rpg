/** Item actions that use the item rather than edit it. Every handler runs with `this` = the item sheet. */
import { startRepair } from '../../documents/item/enchantments.mjs';
import { startDeconstruct } from '../../documents/item/deconstruct.mjs';
import { choosePick } from '../../documents/item/item-picks.mjs';

export const USE_ACTIONS = {
  async rollSpell() {
    await this.item.roll();
  },
  async rollSpellDamage() {
    await this.item.roll('damage');
  },
  async broadcastAchievement() {
    await this.item.announce();
  },
  /** Repair a broken or destroyed gear item held by an actor (3.15 G1). */
  async repairItem(event) {
    event?.preventDefault?.();
    if (!this.isEditable) return;
    const actor = this.item.parent;
    if (actor?.documentName === 'Actor') await startRepair(actor, this.item);
  },
  /** Take a held gear or loot item apart with the Salvage Skill (12.34). */
  async deconstructItem(event) {
    event?.preventDefault?.();
    if (!this.isEditable) return;
    const actor = this.item.parent;
    if (actor?.documentName === 'Actor') await startDeconstruct(actor, this.item);
  },
  /** Make the choice a grant or reaction row waits for (12.43d): roll its die on its table, or pick. */
  async resolveItemPick(event, target) {
    event?.preventDefault?.();
    if (!this.isEditable) return;
    const arrayKey = target?.dataset?.array;
    const index = Number(target?.dataset?.index);
    if (!['grants', 'reactions'].includes(arrayKey) || !Number.isInteger(index)) return;
    await choosePick(this.item, { arrayKey, index });
  }
};

/** The names above: an item with no home yet (a draft) has none of them. */
export const ITEM_USE_ACTIONS = Object.freeze(Object.keys(USE_ACTIONS));
