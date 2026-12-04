/** The crawler sheet's read-only "Kept by Skills" row: the buffs the actor's held Skills keep applied (the Effects tab). */
import { localiseKey } from '../../utils/lang-text.mjs';
import { heldSkillBuffs } from '../../documents/actor/held-buffs.mjs';

/**
 * One chip per buff a held Skill keeps applied, with the Skill's name and Rank in its tooltip.
 * @param {object} context the sheet context (`keptBuffChips` is set)
 * @param {Actor} actor
 */
export function prepareKeptBuffs(context, actor) {
  context.keptBuffsHeading = localiseKey('COG.Buff.Kept.Heading');
  context.keptBuffChips = heldSkillBuffs(actor).map((entry) => {
    const rank = Number(entry.system?.rank) || 0;
    const data = { buff: entry.name, skill: entry.sourceSkillName, rank };
    return { id: entry.id, label: localiseKey('COG.Buff.Kept.Chip', data), tooltip: localiseKey('COG.Buff.Kept.Tooltip', data) };
  });
}
