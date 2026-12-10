/**
 * Item summary block for gear sets: a header line per set the item names ("Set: <label> (4 pieces)",
 * or "(2 of 4 equipped)" for an equipped piece on an owner) and the set's full-set buff. Reads the `set.<id>` tags the
 * item carries and the registered or world definition; the owner's count is the one the actor derived (`selfTags`).
 */
import { workingGear } from '../effects/gear-suppression.mjs';
import { gearSetDefinition } from '../../data/rules/gear-sets.mjs';
import { tierOfCondition, setIdsOfItem, wornPieces } from '../gear/gear-sets.mjs';
import { matchesTagQuery } from '../tag/tag-query.mjs';
import { itemLine, conditionName } from './shared.mjs';
import { gearSetLabel, gearSetText } from './gear-set-text.mjs';

/** @type {import('./shared.mjs').ItemSummaryBlock} */
const gearSet = {
  id: 'gear-set',
  group: 'wield',
  applies: (item) => setIdsOfItem(item).length > 0,
  describe: (item, ctx) => {
    const owned = ctx?.actor?.system?.selfTags;
    const out = [];
    for (const setId of setIdsOfItem(item)) {
      const def = gearSetDefinition(setId);
      const set = gearSetLabel(setId);
      let text = gearSetText('COG.GearSets.Tier.SetLineOpen', { set });
      if (def) {
        // "k of n equipped" only for a piece the count includes (worn, and not dropped by a zero zone)
        text = owned && workingGear(ctx.actor, [item], 'tags').length
          ? gearSetText('COG.GearSets.Tier.SetLineWorn', { set, worn: wornPieces(owned, setId), size: def.size })
          : gearSetText('COG.GearSets.Tier.SetLine', { set, size: def.size });
      }
      out.push(itemLine('mod', text, 'system.tags'));
      const buff = def?.buff ? conditionName('buffs', def.buff, ctx) : '';
      if (buff) out.push(itemLine('mod', gearSetText('COG.GearSets.Tier.FullSet', { buff }), 'system.tags'));
    }
    return out;
  }
};

/**
 * Mark each line whose source row names a gear-set tier and holds on the owner's own tags (`stateBadge`: "IN FORCE").
 * The row is found by the line's `rowPath` (`system.<array>.<index>`); a line with no such row, or no tier, is left alone.
 * @param {Array<object>} lines the lines `describeItem` collected (changed in place)
 * @param {object} item
 * @param {Iterable<string>|null|undefined} selfTags the owner's `system.selfTags`
 */
export function markTiersInForce(lines, item, selfTags) {
  if (!selfTags) return lines;
  const tags = selfTags instanceof Set ? selfTags : new Set(selfTags);
  for (const line of lines) {
    const at = /^system\.(\w+)\.(\d+)(?:\.|$)/.exec(line.rowPath ?? '');
    const condition = at ? item.system?.[at[1]]?.[Number(at[2])]?.condition : null;
    if (condition && tierOfCondition(condition).length && matchesTagQuery(tags, condition)) line.stateBadge = gearSetText('COG.GearSets.Badge.InForce');
  }
  return lines;
}

/** @type {ReadonlyArray<import('./shared.mjs').ItemSummaryBlock>} */
export const BLOCKS = Object.freeze([gearSet]);
