/**
 * src/utils/item-check/rules/kept-buffs.mjs
 * The buffs a Skill keeps applied while it is held (`system.persistentBuffs`): each must exist in this world; only its
 * per-round heal is in force, so a kept buff with other rows warns; and a Skill that also heals over time on use heals twice.
 */
import { registerItemRule, finding } from '../registry.mjs';
import { listReferenceFindings } from '../rows.mjs';
import { hasEffectBesidesHeal } from './buff.mjs';
import { stringList } from '../read.mjs';

registerItemRule('*', (item, ctx) => {
  if (item?.type !== 'skill') return [];
  const kept = stringList(item, 'persistentBuffs');
  if (!kept.length) return [];
  const out = listReferenceFindings(item, 'persistentBuffs', ctx);
  kept.forEach((ref, i) => {
    const buff = ctx.resolve.find?.('buffs', ref);
    if (buff && hasEffectBesidesHeal(buff, ctx)) out.push(finding('skillItem.kept-buff-has-rows', 'warning', `system.persistentBuffs[${i}]`, { ref }));
  });
  if (item.system?.healing?.isHoT === true) out.push(finding('skillItem.kept-buff-and-hot', 'warning', 'system.persistentBuffs'));
  return out;
});
