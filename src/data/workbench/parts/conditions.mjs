/**
 * src/data/workbench/parts/conditions.mjs
 * The condition chips: one part per tag of the curated list (`BIN_CONDITIONS`). A chip writes nothing on its own: the window
 * puts its tag on the row it is dropped on, or on the most recently added part that takes conditions, through
 * `addQueryTag` (`conditions.mjs` decides which list). `find` returns the rows whose condition carries the tag, so a condition
 * written by hand on a row card is drawn as a tag too (struck through when it is in `none`), in the colour of the part it limits.
 */
import { getTagDefinition } from '../../tag-definitions.mjs';
import { BIN_CONDITIONS, CONDITION_ROW_ARRAYS, conditionTagId, conditionTagOn } from '../conditions.mjs';
import { registerWorkbenchPart } from '../registry.mjs';
import { colourKey } from './elements.mjs';

/** The colour of the row a tag limits: its damage type's, the gem's gold for a to-hit row, else neutral. */
function rowColour(table, row) {
  if (table === 'attackModifiers') return 'gold';
  return row?.damageType ? colourKey(row.damageType) : 'neutral';
}

for (const condition of BIN_CONDITIONS) {
  const stored = conditionTagId(condition);
  registerWorkbenchPart({
    id: `condition.${condition.tag}`,
    group: 'conditions',
    createTypes: ['weapon', 'buff', 'debuff'],
    labelKey: 'COG.Workbench.Part.Condition.Label',
    labelData: { name: getTagDefinition(condition.tag)?.label || condition.tag },
    hintKey: 'COG.Workbench.Part.Condition.Hint',
    slot: 'tag',
    mark: { kind: 'tag', colour: 'neutral' },
    conditionTag: stored,
    add: () => ({}),
    // The row arrays of the kind being drawn (`ctx.conditionArrays`), else the weapon's (10.57h G4).
    find: (system, ctx) => (ctx?.conditionArrays ?? CONDITION_ROW_ARRAYS).flatMap((table) => (Array.isArray(system?.[table]) ? system[table] : []).flatMap((row, index) => {
      const query = row?.condition;
      const here = conditionTagOn(stored, table);
      const buckets = ['all', 'any', 'none'].filter((bucket) => here && Array.isArray(query?.[bucket]) && query[bucket].includes(here));
      if (!buckets.length) return [];
      return [{ path: `system.${table}.${index}.condition`, markKind: buckets.includes('none') ? 'tagNone' : 'tag', colour: rowColour(table, row) }];
    }))
  });
}
