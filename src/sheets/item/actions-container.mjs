/** Item sheet actions of a container's Contents readout (12.36). Every handler runs with `this` = the item sheet. */
import { takeOutOfContainer } from '../../documents/item/container-moves.mjs';
import { refuseGmOnlyItem } from '../../documents/actor/gm-only-items.mjs';

/** The held item a Contents row's control names, on the same actor as this sheet's item. */
const heldItem = (sheet, target) => sheet.item.parent?.items.get(target?.dataset?.itemId) ?? null;

export const CONTAINER_ACTIONS = {
  /** Take one held item out into the loose inventory. */
  async takeOutOfContainer(event, target) {
    event?.preventDefault?.();
    if (!this.isEditable) return;
    const held = heldItem(this, target);
    if (held) await takeOutOfContainer(held);
  },
  /** Open a held item's own sheet. */
  openHeldItem(event, target) {
    event?.preventDefault?.();
    const held = heldItem(this, target);
    if (held && !refuseGmOnlyItem(held)) held.sheet?.render({ force: true });
  }
};
