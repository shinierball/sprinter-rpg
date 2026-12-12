/**
 * The pick a grant or reaction row waits for until its item is received (12.45; the schema is `pickField`, the engine
 * `utils/gear/row-pick.mjs`). One editor serves both arrays: a kind select (the array's own kind, or none), the die the
 * owner may roll and the table lines it reads (`min`, `max`, `value`). Inputs are named `<rowPath>.pick.<field>`; the
 * line Add and Remove controls are actions with no `name` (CONTRIBUTING §5). Labels, options and names are computed here.
 */
import { PICK_ARRAYS } from '../../utils/gear/row-pick.mjs';
import { rowWaitsForPick } from '../../models/items/grant-validation.mjs';
import { toArray } from './util.mjs';

/**
 * The view of a row's pick editor, or null for an array that carries no pick.
 * @param {string} arrayKey `grants` or `reactions`
 * @param {object} row the stored row
 * @param {number} idx the row's index in `system.<arrayKey>`
 * @returns {{ arrayKey: string, index: number, active: boolean, kindName: string, rollName: string, roll: string, kindOptions: object[], lines: object[] }|null}
 */
export function rowPickView(arrayKey, row, idx) {
  const kind = PICK_ARRAYS[arrayKey];
  if (!kind) return null;
  const path = `system.${arrayKey}.${idx}.pick`;
  const stored = row?.pick && typeof row.pick === 'object' ? row.pick : {};
  const current = String(stored.kind ?? '');
  return {
    arrayKey,
    index: idx,
    active: rowWaitsForPick(row),
    kindName: `${path}.kind`,
    rollName: `${path}.roll`,
    roll: String(stored.roll ?? ''),
    kindOptions: [
      { value: '', label: 'COG.Rows.Pick.None', selected: current === '' },
      { value: kind, label: kind === 'skill' ? 'COG.Rows.Pick.Skill' : 'COG.Rows.Pick.Race', selected: current === kind }
    ],
    lines: toArray(stored.table).map((line, i) => ({
      index: i,
      minName: `${path}.table.${i}.min`, min: Number(line?.min) || 0,
      maxName: `${path}.table.${i}.max`, max: Number(line?.max) || 0,
      valueName: `${path}.table.${i}.value`, value: String(line?.value ?? '')
    }))
  };
}

/**
 * A submitted pick laid over the stored one and cleaned: the table arrives as an index-keyed object, its numbers as text.
 * @param {object} stored the row's stored pick
 * @param {object} submitted the pick the form posted (any fields may be missing)
 * @returns {object}
 */
export function mergeRowPick(stored, submitted) {
  const out = { ...(stored && typeof stored === 'object' ? stored : {}), ...(submitted && typeof submitted === 'object' ? submitted : {}) };
  if (out.roll !== undefined) out.roll = String(out.roll ?? '').trim();
  if (out.table !== undefined) {
    out.table = toArray(out.table).map((line) => ({
      min: Math.trunc(Number(line?.min)) || 0,
      max: Math.trunc(Number(line?.max)) || 0,
      value: String(line?.value ?? '').trim()
    }));
  }
  return out;
}

/** The next table line: it starts one past the last line's `max` (or at 1), covering one number. */
export function nextPickLine(table) {
  const last = toArray(table).at(-1);
  const min = last ? (Math.trunc(Number(last.max)) || 0) + 1 : 1;
  return { min, max: min, value: '' };
}
