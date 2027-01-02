/**
 * tools/official-import/engine/module-tables.mjs
 * PLAN 17.11 (design D12 part 2, Question 6410): the module as a text source for table cells. Pure; `parse` is
 * injected as everywhere in the engine. The module's RollTable holds one result per row, its `description` one labelled
 * paragraph per printed column (`<strong><column>:</strong> text`), so the n-th paragraph is our n-th text cell (by position).
 *
 * A table takes nothing from the module (`rows: null` and the reason) unless the cross-check's own table checks (`diffDocument`,
 * D10: formula, result count, ranges) all agree and every result holds exactly as many readable paragraphs as the recipe has
 * printed columns. A reviewed recipe entry that pairs the rows of a table that fails these is not built yet (Question 6411).
 * Which of our cells then take the text, by equal range, is the merge the system's `planImport` would run (Question 6410).
 */
import { htmlUnits } from './html-to-text.mjs';
import { DIFF_STATUS, diffDocument } from './diff.mjs';

/** Why a table takes nothing. */
export const TABLE_NOTHING = Object.freeze({
  formula: 'formula',
  ranges: 'ranges',
  columns: 'columns',
  unreadable: 'unreadable',
  missing: 'missing',
});

/** The cell a unit gives: the text after its label, or a paragraph with no label as it stands. */
const cellOf = (unit) => (unit.lead !== undefined ? unit.rest : unit.text) ?? '';

/**
 * The module's rows for one of our tables.
 * @param {object|null} official the module's RollTable (`formula`, `results[]` with `range` and `description` HTML)
 * @param {object} recipe our table recipe (`formula`, `columns`, `rows[].range`)
 * @param {(html: string) => Document} parse
 * @returns {{ rows: { range: number[], cells: string[] }[]|null, reason: string|null }}
 */
export function moduleTable(official, recipe, parse) {
  if (!official) return { rows: null, reason: TABLE_NOTHING.missing };
  const checks = Object.fromEntries(diffDocument('table', recipe, official).map((c) => [c.field, c.status]));
  if (checks.formula !== DIFF_STATUS.agree) return { rows: null, reason: TABLE_NOTHING.formula };
  if (checks.results !== DIFF_STATUS.agree || checks.ranges !== DIFF_STATUS.agree) return { rows: null, reason: TABLE_NOTHING.ranges };
  const rows = [];
  for (const result of official.results ?? []) {
    const units = htmlUnits(result.description, parse);
    if (units.some((u) => u.unsupported)) return { rows: null, reason: TABLE_NOTHING.unreadable };
    if (!Number.isInteger(recipe.columns) || units.length !== recipe.columns) return { rows: null, reason: TABLE_NOTHING.columns };
    rows.push({ range: [...result.range], cells: units.map(cellOf) });
  }
  return { rows, reason: null };
}
