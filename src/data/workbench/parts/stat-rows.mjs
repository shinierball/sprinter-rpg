/**
 * src/data/workbench/parts/stat-rows.mjs
 * Fixed stat grants as the Workbench finds and writes them: a `system.grants` row `{ kind: 'stat', stat, value }` with no `mode`
 * (the schema's initial mode is `fixed`) and no `percent`, which is what the magic item generator's flat stat property writes and
 * what equipped gear adds to the owner's stat (`collectGearBonuses`). One definition for the stat gem and every later stat part.
 * It also holds the helpers of the signed rows (10.60c1b): the rows a buff or debuff carries with a sign (a stat, DR, Evade, attack
 * or check bonus, a limb), found by their sign so a boost and a penalty are two parts over one stored shape.
 */
import { getPath } from '../../../utils/set-path.mjs';

/** The grant kind of a stat row. */
const STAT_KIND = 'stat';

/** The mode a stat row has when it says none: the schema's initial. */
const FIXED = 'fixed';

/** The two signs of a pair of parts (a boost and a penalty). */
export const SIGNS = Object.freeze({ boost: 1, penalty: -1 });

/**
 * Whether a stored number has the sign of a part: a penalty is below zero, a boost is anything else (so a row whose amount was
 * typed to 0 stays with the boost and is never lost between the two).
 * @param {*} value
 * @param {number} sign `SIGNS.boost` or `SIGNS.penalty`
 * @returns {boolean}
 */
function hasSign(value, sign) {
  const number = Number(value) || 0;
  return sign < 0 ? number < 0 : number >= 0;
}

/**
 * The places in the draft that hold a fixed stat grant: a stat row with no mode or the fixed mode, and no percent.
 * @param {object} system the draft's `system`
 * @param {number} [sign] when given, only the rows of that sign (`SIGNS`); the weapon's stat gem takes both
 * @returns {Array<{ path: string }>}
 */
export function findFixedStatRows(system, sign = 0) {
  return (Array.isArray(system?.grants) ? system.grants : []).flatMap((row, index) => (
    row?.kind === STAT_KIND && (!row.mode || row.mode === FIXED) && !Number(row.percent) && (!sign || hasSign(row.value, sign)) ? [{ path: `system.grants.${index}` }] : []
  ));
}

/**
 * The update that appends one fixed stat grant (no `mode` key, as the generator writes it).
 * @param {object} system the draft's `system`
 * @param {{ stat: string, value: number }} row
 * @returns {{ 'system.grants': object[] }}
 */
export function addFixedStatRow(system, { stat, value }) {
  return { 'system.grants': [...(Array.isArray(system?.grants) ? system.grants : []), { kind: STAT_KIND, stat, value }] };
}

/**
 * The update that appends one row to a row array of the draft.
 * @param {object} system the draft's `system`
 * @param {string} table `grants`, `defenseModifiers`, `attackModifiers` ...
 * @param {object} row
 * @returns {object}
 */
export function appendRow(system, table, row) {
  return { [`system.${table}`]: [...(Array.isArray(system?.[table]) ? system[table] : []), row] };
}

/**
 * The places of the rows of a table that `keep` accepts.
 * @param {object} system the draft's `system`
 * @param {string} table
 * @param {(row: object) => boolean} keep
 * @returns {Array<{ path: string }>}
 */
export function rowsWhere(system, table, keep) {
  return (Array.isArray(system?.[table]) ? system[table] : []).flatMap((row, index) => (keep(row) ? [{ path: `system.${table}.${index}` }] : []));
}

/**
 * The places of the rows of one kind and sign in a table (`defenseModifiers` kind `dr`, `attackModifiers` kind `bonus`).
 * @param {object} system the draft's `system`
 * @param {string} table
 * @param {string} kind the row's `kind`
 * @param {number} sign `SIGNS.boost` or `SIGNS.penalty`
 * @returns {Array<{ path: string }>}
 */
export function findSignedRows(system, table, kind, sign) {
  return rowsWhere(system, table, (row) => row?.kind === kind && hasSign(row.value, sign));
}

/**
 * The update that deletes the row a part was found at (`system.<table>.<index>`).
 * @param {object} system the draft's `system`
 * @param {string} path
 * @returns {object}
 */
export function removeRowAt(system, path) {
  const [, table, index] = String(path).split('.');
  const rows = Array.isArray(system?.[table]) ? system[table] : [];
  return { [`system.${table}`]: rows.filter((row, at) => String(at) !== index) };
}

/** The `amount` blank of a part is the number its row keeps in `field` (`value`, or `flat`); the other keys are the row's own fields. */
export const amountIn = (field) => ({
  blankValue: (system, place, key) => (key === 'amount' ? getPath({ system }, `${place}.${field}`) : undefined),
  setBlank: (system, place, key, value) => (key === 'amount' ? { [`${place}.${field}`]: value } : undefined)
});

/**
 * The `amount` blank of one part of a signed pair: it shows how much (the magnitude) and writes it with the part's own sign, so
 * typing 2 into a penalty makes -2 and the row never jumps to the other part.
 * @param {number} sign `SIGNS.boost` or `SIGNS.penalty`
 * @param {string} [field] the row's field; empty when the place is the number itself (a limb)
 */
export function signedAmountIn(sign, field = 'value') {
  const path = (place) => (field ? `${place}.${field}` : place);
  return {
    blankValue: (system, place, key) => (key === 'amount' ? Math.abs(Number(getPath({ system }, path(place))) || 0) : undefined),
    setBlank: (system, place, key, value) => (key === 'amount' ? { [path(place)]: sign * Math.abs(Math.trunc(Number(value) || 0)) } : undefined)
  };
}
