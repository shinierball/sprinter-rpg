import { BASE_HEALTH_BAR_SLOTS } from '../row-kinds/defense.mjs';

/**
 * The Health Bar of a crawler from the `healthBarCount` and `topSlotAdd` rows in force (12.43e): ten slots plus the counts
 * (never fewer than one), each holding `hpPerBar` HP, plus the top slot's extra HP. Pure.
 * @param {number} hpPerBar Con Mod (the HP a slot holds)
 * @param {{ slotCount?: number, topSlotAdd?: number }[]} defenses the static defence totals of each source group
 * @returns {{ slots: number, topSlotAdd: number, max: number }}
 */
export function derivedSlotLayout(hpPerBar, defenses) {
  const slots = Math.max(1, BASE_HEALTH_BAR_SLOTS + defenses.reduce((sum, d) => sum + (Number(d?.slotCount) || 0), 0));
  const topSlotAdd = defenses.reduce((sum, d) => sum + (Number(d?.topSlotAdd) || 0), 0);
  return { slots, topSlotAdd, max: slots * hpPerBar + topSlotAdd };
}

/** The top slot's extra HP a hit judges against (0 when the actor has none). */
export function topSlotAddOf(actor) {
  return Number(actor?.system?.attributes?.hp?.topSlotAdd) || 0;
}

/** The slot count the sheet draws for a crawler (ten when no row changed it). */
export function drawnSlots(actor) {
  return Number(actor?.system?.attributes?.hp?.slots) || BASE_HEALTH_BAR_SLOTS;
}

/**
 * Health Bar slots a hit removes when a held item enlarges the top slot (`topSlotAdd`, 12.43e, Question 4454 a).
 * The top slot (the 100% slot) holds `hpPerBar + topSlotAdd` HP: while it is whole, the first `topSlotAdd` HP of
 * damage are part of it and only what is left over empties slots of `hpPerBar`. Once it is gone every slot is
 * `hpPerBar` again. Partial slots are never removed (a hit that does not empty a slot costs no HP). Pure.
 * @param {number} hpBefore Health before the hit
 * @param {number} damage damage that reached the regular slots (after temporary pools)
 * @param {{ hpPerBar: number, hpMax: number, topSlotAdd?: number }} bar `hpMax` includes `topSlotAdd`
 * @returns {{ slotsLost: number, hpLost: number }}
 */
export function slotsRemoved(hpBefore, damage, { hpPerBar, hpMax, topSlotAdd = 0 }) {
  const perBar = Number(hpPerBar) > 0 ? Number(hpPerBar) : 1;
  const dmg = Number.isFinite(Number(damage)) ? Math.max(0, Number(damage)) : 0;
  const top = Math.max(0, Number(topSlotAdd) || 0);
  const topWhole = top > 0 && Number(hpBefore) > Number(hpMax) - perBar - top;
  if (!topWhole) {
    const slotsLost = Math.floor(dmg / perBar);
    return { slotsLost, hpLost: slotsLost * perBar };
  }
  const slotsLost = Math.floor(Math.max(0, dmg - top) / perBar);
  return { slotsLost, hpLost: slotsLost > 0 ? slotsLost * perBar + top : 0 };
}
