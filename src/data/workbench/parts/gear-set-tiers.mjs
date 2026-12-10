/**
 * src/data/workbench/parts/gear-set-tiers.mjs
 * The "With n pieces" condition chips of a gear draft that belongs to a set. One chip per piece count from `GEAR_SET_MIN_SIZE` to the set's size; it limits a row to a
 * wearer who has that many pieces of the set on, written as the tier tag the sheet's Tier select writes, so the chip and the
 * sheet agree. Like the other condition chips it writes nothing on its own: the window puts its tag on the row it is dropped on.
 */
import { GEAR_SET_MIN_SIZE } from '../../rules/gear-sets.mjs';
import { gearSetTierTag, selfTag } from '../../tag-vocabulary.mjs';
import { registerWorkbenchFamily } from '../registry.mjs';
import { conditionChipFinder } from './condition-chip.mjs';

/** The part of one tier of one set. */
function tierPart(set, pieces) {
  const stored = selfTag(gearSetTierTag(set.id, pieces));
  return {
    id: `condition.set.${set.id}.pieces_${pieces}`,
    group: 'conditions',
    labelKey: 'COG.GearSets.Workbench.Chip',
    labelData: { pieces, set: set.label },
    hintKey: 'COG.GearSets.Workbench.ChipHint',
    slot: 'tag',
    mark: { kind: 'tag', colour: 'neutral' },
    conditionTag: stored,
    add: () => ({}),
    find: conditionChipFinder(stored)
  };
}

registerWorkbenchFamily({
  id: 'gear-set-tiers',
  createTypes: ['gear'],
  /** `ctx.gearSets` is the draft's sets, `[{ id, label, size }]` (the gear kind's glue reads them off the draft). */
  parts: (ctx) => (ctx.gearSets ?? []).flatMap((set) => {
    const tiers = [];
    for (let pieces = GEAR_SET_MIN_SIZE; pieces <= set.size; pieces++) tiers.push(tierPart(set, pieces));
    return tiers;
  })
});
