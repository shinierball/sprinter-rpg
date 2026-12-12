/**
 * The rows of an item that wait for the pick made when it is received (12.43d, Question 4453). A row waiting for its pick
 * is inert: every reader of grant and reaction rows asks `rowWaitsForPick` (`models/items/grant-validation.mjs`).
 */
import { rowWaitsForPick } from '../../models/items/grant-validation.mjs';

/** The row arrays that can carry a pick, by the kind each asks for. */
export const PICK_ARRAYS = Object.freeze({ grants: 'skill', reactions: 'race' });

/** The rows of one array of an item (an empty list when it has none). */
export const rowsOf = (item, arrayKey) => (Array.isArray(item?.system?.[arrayKey]) ? item.system[arrayKey] : []);

/**
 * The rows of an item that wait for their pick.
 * @param {object} item
 * @returns {Array<{ arrayKey: 'grants'|'reactions', index: number, kind: 'skill'|'race', roll: string, table: object[], label: string }>}
 */
export function pendingPicks(item) {
  const out = [];
  for (const [arrayKey, kind] of Object.entries(PICK_ARRAYS)) {
    rowsOf(item, arrayKey).forEach((row, index) => {
      if (!rowWaitsForPick(row) || row.pick.kind !== kind) return;
      out.push({ arrayKey, index, kind, roll: String(row.pick.roll ?? ''), table: Array.isArray(row.pick.table) ? row.pick.table : [], label: String(row.label ?? '') });
    });
  }
  return out;
}
