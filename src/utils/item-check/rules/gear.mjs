/**
 * src/utils/item-check/rules/gear.mjs
 * Gear rules: armour (gear tagged `kind.armor`; a cape, boots or a saddle is not told to give DR) that gives no Damage Resistance, effects and grants that point at nothing, incomplete rows, and
 * bonus dice on gear that is not a weapon (they ride on every attack the wearer makes).
 */
import { registerItemRule, finding } from '../registry.mjs';
import { rowFindings } from '../rows.mjs';
import { liveRows, itemTagIds } from '../read.mjs';
import { ARMOR_KIND_TAG } from '../../../data/tag-vocabulary.mjs';
import { isWeaponGear, isHeldSlot } from '../../gear/wield-mode.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../tag/tag-behaviour.mjs';

/** Whether gear gives Damage Resistance: a flat `drBonus`, or a `dr` defense row. */
function givesDamageResistance(item) {
  return Number(item.system?.drBonus) > 0 || liveRows(item, 'defenseModifiers').some((row) => row.kind === 'dr');
}

registerItemRule('gear', (item, ctx) => {
  const out = [];
  if (itemTagIds(item).includes(ARMOR_KIND_TAG) && !givesDamageResistance(item)) out.push(finding('gear.armour-no-dr', 'warning', 'system.drBonus'));
  out.push(...rowFindings(item, ctx));
  // Held-slot gear that is not a weapon still takes its hands; gloves say so with the worn tag.
  if (isHeldSlot(item.system?.slot) && item.system?.isWeapon === false && !hasRuleFlag(item, RULE_FLAGS.worn)) out.push(finding('gear.held-takes-hand', 'note', 'system.slot'));
  if (!isWeaponGear(item)) {
    liveRows(item, 'damageModifiers').forEach((row) => {
      if ((row.mode ?? 'add') === 'add' && row.dice) out.push(finding('gear.bonus-dice-non-weapon', 'warning', 'system.damageModifiers', { dice: String(row.dice) }));
    });
  }
  return out;
});
