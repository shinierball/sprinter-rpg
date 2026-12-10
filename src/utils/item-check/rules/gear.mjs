/**
 * src/utils/item-check/rules/gear.mjs
 * Gear rules: armour (gear tagged `kind.armor`; a cape, boots or a saddle is not told to give DR) that gives no Damage Resistance, effects and grants that point at nothing, incomplete rows, and
 * bonus dice on gear that is not a weapon (they ride on every attack the wearer makes).
 */
import { registerItemRule, finding } from '../registry.mjs';
import { rowFindings } from '../rows.mjs';
import { liveRows, itemTagIds } from '../read.mjs';
import { ARMOR_KIND_TAG } from '../../../data/tag-vocabulary.mjs';
import { USAGE_KINDS } from '../../tag/tag-mechanics.mjs';
import { isWeaponGear, isHeldSlot } from '../../gear/wield-mode.mjs';
import { isEmptyQuery } from '../../crafting/craft-materials.mjs';
import { pendingPicks } from '../../gear/row-pick.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../tag/tag-behaviour.mjs';
import { ROW_ARRAYS } from '../../row-kinds.mjs';
import { gearSetDefinition } from '../../../data/rules/gear-sets.mjs';
import { setIdsOfItem, tierOfCondition } from '../../gear/gear-sets.mjs';
import { gearSetLabel } from '../../item-describer/gear-set-text.mjs';

/** Whether gear gives Damage Resistance: a flat `drBonus`, or a `dr` defense row. */
function givesDamageResistance(item) {
  return Number(item.system?.drBonus) > 0 || liveRows(item, 'defenseModifiers').some((row) => row.kind === 'dr');
}

/**
 * A row whose condition names `set.<id>.pieces_n` for a set the item does not carry (it can never
 * hold on the item's own say-so), or for an `n` above the registered size (it can never be reached). Warnings only.
 */
function setTierFindings(item) {
  const carried = setIdsOfItem(item);
  const out = [];
  for (const key of ['grants', ...Object.keys(ROW_ARRAYS)]) {
    (Array.isArray(item.system?.[key]) ? item.system[key] : []).forEach((row, index) => {
      for (const { setId, pieces } of tierOfCondition(row?.condition)) {
        const path = `system.${key}.${index}.condition`;
        const set = gearSetLabel(setId);
        const size = gearSetDefinition(setId)?.size ?? null;
        if (!carried.includes(setId)) out.push({ ...finding('gear.set-tier-no-set', 'warning', path, { set, pieces }), messageKey: 'COG.GearSets.Check.NoSet' });
        else if (size !== null && pieces > size) out.push({ ...finding('gear.set-tier-past-size', 'warning', path, { set, pieces, size }), messageKey: 'COG.GearSets.Check.PastSize' });
      }
    });
  }
  return out;
}

registerItemRule('gear', (item, ctx) => {
  const out = [];
  if (itemTagIds(item).includes(ARMOR_KIND_TAG) && !givesDamageResistance(item)) out.push(finding('gear.armour-no-dr', 'warning', 'system.drBonus'));
  out.push(...rowFindings(item, ctx));
  out.push(...setTierFindings(item));
  // Held-slot gear that is not a weapon still takes its hands; gloves say so with the worn tag.
  if (isHeldSlot(item.system?.slot) && item.system?.isWeapon === false && !hasRuleFlag(item, RULE_FLAGS.worn)) out.push(finding('gear.held-takes-hand', 'note', 'system.slot'));
  // A consumable weapon that also names ammunition spends the ammunition, never itself (a thrown explosive spends itself).
  if (isWeaponGear(item) && itemTagIds(item).includes(USAGE_KINDS.consumable) && !isEmptyQuery(item.system?.ammunition?.query)) {
    out.push(finding('gear.thrown-with-ammunition', 'warning', 'system.ammunition'));
  }
  // A choice still to make when the item is received (12.43d)
  if (pendingPicks(item).length) out.push(finding('gear.pick-pending', 'note', 'system.grants'));
  if (!isWeaponGear(item)) {
    liveRows(item, 'damageModifiers').forEach((row) => {
      if ((row.mode ?? 'add') === 'add' && row.dice) out.push(finding('gear.bonus-dice-non-weapon', 'warning', 'system.damageModifiers', { dice: String(row.dice) }));
    });
  }
  return out;
});
