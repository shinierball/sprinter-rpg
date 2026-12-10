/**
 * src/utils/item-check/rules/effect-immunity.mjs
 * An `effectImmunity` row whose condition names no effect (a set tier and nothing else) stops every Debuff and contest while
 * the condition holds. Meaning is kept; the check says so (a warning, never a block).
 */
import { registerItemRule, finding } from '../registry.mjs';
import { immunityStopsEveryEffect } from '../../row-kinds/defense.mjs';

registerItemRule('*', (item) => {
  const out = [];
  (Array.isArray(item?.system?.defenseModifiers) ? item.system.defenseModifiers : []).forEach((row, index) => {
    if (!row || row.disabled === true || row.kind !== 'effectImmunity') return;
    if (!immunityStopsEveryEffect(row.condition)) return;
    out.push(finding('row.immunity-every-effect', 'warning', `system.defenseModifiers.${index}.condition`));
  });
  return out;
});
