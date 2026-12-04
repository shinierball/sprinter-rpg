/**
 * Add and remove a row of a buff's `debuffTimers`. Every handler runs with `this` = the item sheet.
 */
import { rowIndex, toArray } from './util.mjs';

const stored = (item) => toArray(item.system?.debuffTimers).map((row) => foundry.utils.deepClone(row));

export const DEBUFF_TIMER_ACTIONS = {
  async addDebuffTimer() {
    if (!this.isEditable) return;
    const rows = stored(this.item);
    rows.push({ condition: { all: [], any: [], none: [] }, after: { value: 5, unit: 'minutes' }, fromRank: 0 });
    await this.item.update({ 'system.debuffTimers': rows });
  },

  async removeDebuffTimer(event, target) {
    if (!this.isEditable) return;
    const rows = stored(this.item);
    const idx = rowIndex(target);
    if (idx < 0 || idx >= rows.length) return;
    rows.splice(idx, 1);
    await this.item.update({ 'system.debuffTimers': rows });
  }
};
