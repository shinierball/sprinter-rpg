/**
 * The crawler sheet's worn-sets chips: one per set with a piece on, "Name 3/4" (`2/?` for a set with
 * no definition), and a tooltip listing the tiers in force and what the next piece adds. The count is the one the actor
 * derived (`system.selfTags`); the lines are the describer's, so the tooltip says what the item sheet says.
 */
import { langText } from '../../utils/lang-text.mjs';
import { gearSetDefinition } from '../../data/rules/gear-sets.mjs';
import { describeItem } from '../../utils/item-describer/index.mjs';
import { conditionName } from '../../utils/item-describer/shared.mjs';
import { gearSetLabel, gearSetText } from '../../utils/item-describer/gear-set-text.mjs';
import { workingGear } from '../../utils/effects/gear-suppression.mjs';
import { setIdsOfItem, tierOfCondition, wornPieces, wornSetIds } from '../../utils/gear/gear-sets.mjs';

const text = langText({
  'COG.GearSets.Crawler.InForce': 'In force:',
  'COG.GearSets.Crawler.Next': 'Next piece adds:',
  'COG.GearSets.Crawler.Nothing': 'Nothing yet.'
});

/** The tier a line's source row names, or null: the row is found by the line's `rowPath` (`system.<array>.<index>`). */
function tierOfLine(line, piece) {
  const at = /^system\.(\w+)\.(\d+)(?:\.|$)/.exec(line.rowPath ?? '');
  return at ? tierOfCondition(piece.system?.[at[1]]?.[Number(at[2])]?.condition) : [];
}

/**
 * The chips for the worn sets, or `[]` with nothing worn.
 * @param {object} actor
 * @returns {Promise<Array<{ id: string, label: string, count: number, size: (number|string), complete: boolean, tooltip: string }>>}
 */
export async function wornSetChips(actor) {
  const tags = actor?.system?.selfTags;
  if (!tags) return [];
  // The pieces the count was made from: worn gear whose tags still reach the wearer (a zero zone drops the rest)
  const worn = workingGear(actor, Array.from(actor.items ?? []), 'tags');
  const chips = [];
  for (const id of wornSetIds(tags)) {
    const count = wornPieces(tags, id);
    const def = gearSetDefinition(id);
    const inForce = [];
    const next = [];
    for (const piece of worn.filter((p) => setIdsOfItem(p).includes(id))) {
      for (const line of await describeItem(piece, { actor })) {
        const tiers = tierOfLine(line, piece).filter((tier) => tier.setId === id);
        if (!tiers.length) continue;
        if (line.stateBadge) inForce.push(`${piece.name}: ${line.text}`);
        else if (tiers.some((tier) => tier.pieces === count + 1)) next.push(`${piece.name}: ${line.text}`);
      }
    }
    const buff = def?.buff && def.size === count + 1 ? conditionName('buffs', def.buff, { actor }) : '';
    if (buff) next.push(gearSetText('COG.GearSets.Tier.FullSet', { buff }));
    const section = (head, list) => [head, ...(list.length ? list : [text('COG.GearSets.Crawler.Nothing')])];
    chips.push({
      id,
      label: gearSetLabel(id),
      count,
      size: def ? def.size : '?',
      complete: Boolean(def && count >= def.size),
      tooltip: [...section(text('COG.GearSets.Crawler.InForce'), inForce), ...section(text('COG.GearSets.Crawler.Next'), next)].join('\n')
    });
  }
  return chips;
}
