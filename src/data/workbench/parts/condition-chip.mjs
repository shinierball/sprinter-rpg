/**
 * src/data/workbench/parts/condition-chip.mjs
 * What every condition chip shares: how it finds the rows whose condition carries its tag. No part is registered here, so a file that
 * registers chips (`conditions.mjs`, `gear-set-tiers.mjs`) can import it.
 */
import { CONDITION_ROW_ARRAYS, conditionTagOn } from '../conditions.mjs';
import { colourKey } from './elements.mjs';

/** The colour of the row a tag limits: its damage type's, the gem's gold for a to-hit row, else neutral. */
function rowColour(table, row) {
  if (table === 'attackModifiers') return 'gold';
  return row?.damageType ? colourKey(row.damageType) : 'neutral';
}

/**
 * A condition chip's `find`: the rows (of the arrays the kind being drawn limits) whose condition carries the chip's tag.
 * @param {string} stored the tag as a row stores it
 * @returns {(system: object, ctx?: object) => Array<{ path: string, markKind: string, colour: string }>}
 */
export const conditionChipFinder = (stored) => (system, ctx) => (ctx?.conditionArrays ?? CONDITION_ROW_ARRAYS).flatMap((table) => (Array.isArray(system?.[table]) ? system[table] : []).flatMap((row, index) => {
  const query = row?.condition;
  const here = conditionTagOn(stored, table);
  const buckets = ['all', 'any', 'none'].filter((bucket) => here && Array.isArray(query?.[bucket]) && query[bucket].includes(here));
  if (!buckets.length) return [];
  return [{ path: `system.${table}.${index}.condition`, markKind: buckets.includes('none') ? 'tagNone' : 'tag', colour: rowColour(table, row) }];
}));
