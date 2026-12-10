/**
 * src/data/workbench/parts/conditions.mjs
 * The condition chips: one part per tag of the curated list (`BIN_CONDITIONS`). A chip writes nothing on its own: the window
 * puts its tag on the row it is dropped on, or on the most recently added part that takes conditions, through
 * `addQueryTag` (`conditions.mjs` decides which list). `find` returns the rows whose condition carries the tag, so a condition
 * written by hand on a row card is drawn as a tag too (struck through when it is in `none`), in the colour of the part it limits.
 */
import { getTagDefinition } from '../../tag-definitions.mjs';
import { BIN_CONDITIONS, conditionTagId } from '../conditions.mjs';
import { registerWorkbenchPart } from '../registry.mjs';
import { conditionChipFinder } from './condition-chip.mjs';

for (const condition of BIN_CONDITIONS) {
  const stored = conditionTagId(condition);
  registerWorkbenchPart({
    id: `condition.${condition.tag}`,
    group: 'conditions',
    createTypes: ['weapon', 'buff', 'debuff', 'gear', 'spell', 'skill', 'attack'],
    labelKey: 'COG.Workbench.Part.Condition.Label',
    labelData: { name: getTagDefinition(condition.tag)?.label || condition.tag },
    hintKey: 'COG.Workbench.Part.Condition.Hint',
    slot: 'tag',
    mark: { kind: 'tag', colour: 'neutral' },
    conditionTag: stored,
    add: () => ({}),
    // The row arrays of the kind being drawn (`ctx.conditionArrays`), else the weapon's (10.57h G4).
    find: conditionChipFinder(stored)
  });
}
