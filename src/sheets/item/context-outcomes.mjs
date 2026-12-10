/**
 * Outcome tables (loot scratch-offs and consumables, gear activated abilities): integer weights,
 * their total, and per-row select options (CONTRIBUTING §5).
 */

import { firstScalar } from '../../utils/first-scalar.mjs';
import { statOptions, pickOptions } from '../../utils/ui/field-options.mjs';
import { identifierOptions, pickedBadge } from '../../utils/ui/identifier-options.mjs';
import { rollsNoDamage } from '../../utils/damage/base-damage.mjs';
import { outcomeWeight } from '../../utils/loot/outcome-weights.mjs';
import { outcomeBuffRank } from '../../utils/loot/outcome-buff.mjs';
import { isScratchLootType, LOOT_TYPE_CHOICES } from '../../models/items/loot-model.mjs';
import { ENCHANT_ITEM_OUTCOME, RECHARGE_OUTCOME, COAT_WEAPON_OUTCOME, POISONED_IDENTIFIER, outcomeCoatBonus, RESTORE_RESOURCES, OUTCOME_TARGET_TYPES, OUTCOME_EXECUTION_MODES, outcomeRestore, outcomeRecharge, outcomeTypeOptions } from '../../utils/loot/outcome-defaults.mjs';
import { unitOptions } from './context-timing.mjs';
import { buildQueryView } from './context-query.mjs';
import { buildBlueprintContext, buildEnchantmentLedgerContext, buildTemplateViews } from './context-blueprint.mjs';

const TARGET_LABELS = Object.freeze({ self: 'Self', closest_mob: 'Closest Mob', target: 'Targeted Token' });
const EXECUTION_MODE_LABELS = Object.freeze({ all: 'All Effects (Guaranteed Combo)', random: 'Weighted Random Outcome' });
const labelled = (ids, labels) => ids.map((id) => ({ id, label: labels[id] ?? id }));

/**
 * The Target select of an outcome row: every {@link OUTCOME_TARGET_TYPES} entry, the stored one selected (a blank target reads as Self).
 * @param {string} targetType the row's stored `targetType`
 */
function outcomeTargetOptions(targetType) {
  return pickOptions(labelled(OUTCOME_TARGET_TYPES, TARGET_LABELS), targetType || 'self');
}

/**
 * The Execution Mode select: every {@link OUTCOME_EXECUTION_MODES} entry. The loot sheet adds a leading blank "Default" choice
 * (selected when no mode is stored); the gear sheet has none and shows the default mode, `all`, when blank.
 * @param {string} mode the item's stored `executionMode`
 * @param {{ blankLabel?: string|null }} [options]
 */
export function executionModeOptions(mode, { blankLabel = null } = {}) {
  const entries = labelled(OUTCOME_EXECUTION_MODES, EXECUTION_MODE_LABELS);
  return pickOptions(entries, blankLabel === null ? mode || OUTCOME_EXECUTION_MODES[0] : mode, { blankLabel });
}

/**
 * The table select of an `enchant_item` row: a blank first option, every table (selected by key, else by uuid; only the
 * first match), and the saved table as an extra selected option when the list no longer holds it.
 * @param {object[]} tables `{ uuid, key, name, group }`
 * @param {object} out the outcome row
 */
export function enchantTableOptions(tables, out) {
  const key = typeof out.tableKey === 'string' ? out.tableKey.trim() : '';
  const uuid = typeof out.tableUuid === 'string' ? out.tableUuid.trim() : '';
  const none = globalThis.game?.i18n?.localize?.('COG.Outcome.EnchantTable.None') ?? '(no table: fixed enchantments only)';
  let matched = false;
  const options = (Array.isArray(tables) ? tables : []).map((t) => {
    const hit = !matched && Boolean(key ? t.key === key : (uuid && (t.uuid === uuid || t.id === uuid)));
    if (hit) matched = true;
    return { value: t.uuid || t.id, key: t.key || '', name: t.name, group: t.group || '', selected: hit };
  });
  const saved = key || uuid;
  if (saved && !matched) options.unshift({ value: uuid || key, key, name: out.tableName || saved, group: '', selected: true });
  return [{ value: '', key: '', name: none, group: '', selected: !saved }, ...options];
}

/**
 * The filter select of a `cure_debuff` row (`debuffTarget`, read by `cureDebuffs`): all debuffs, one catalog debuff by
 * identifier, or a damage type. A stored value the lists lack stays as its own selected option.
 * @param {object} out the outcome row
 * @param {object[]} debuffs the debuff catalog
 * @param {string[]} damageTypes
 */
export function cureFilterOptions(out, debuffs, damageTypes) {
  const raw = Array.isArray(out.debuffTarget) ? out.debuffTarget[0] : out.debuffTarget;
  const current = String(raw ?? '').trim().toLowerCase() || 'all';
  const options = [{ value: 'all', label: 'All debuffs' }];
  const seen = new Set(['all']);
  for (const d of Array.isArray(debuffs) ? debuffs : []) {
    const id = d?.system?.identifier;
    if (!id || seen.has(id.toLowerCase())) continue;
    seen.add(id.toLowerCase());
    options.push({ value: id, label: `Debuff: ${d.name}` });
  }
  for (const dt of Array.isArray(damageTypes) ? damageTypes : []) {
    const value = String(dt).toLowerCase();
    if (seen.has(value)) continue;
    seen.add(value);
    options.push({ value, label: `Damage type: ${dt}` });
  }
  const result = options.map((o) => ({ ...o, selected: o.value.toLowerCase() === current }));
  if (!result.some((o) => o.selected)) result.push({ value: current, label: current, selected: true });
  return result;
}

/**
 * The length inputs of a Grant Buff row: `duration` is `{ type, value }`; a stored string (a debuff row's text) reads as none.
 * @param {object} out the outcome row
 * @param {number} idx
 */
function buffLastsView(out, idx) {
  const stored = out.duration && typeof out.duration === 'object' ? out.duration : {};
  const type = String(firstScalar(stored.type, '')).trim();
  return {
    valueName: `system.outcomes.${idx}.duration.value`,
    unitName: `system.outcomes.${idx}.duration.type`,
    value: Number(firstScalar(stored.value, 0)) || '',
    unitOptions: [{ value: '', label: globalThis.game?.i18n?.localize?.('COG.Loot.Sheet.Outcome.BuffOwnLength') ?? "Buff's own length", selected: !type }, ...unitOptions('duration', type)]
  };
}

/**
 * Decorate `context.system.outcomes` rows (a render-only copy) and set the weight totals.
 * @param {object} context
 * @returns {number} total weight
 */
export function buildOutcomesContext(context) {
  const outcomes = context.system.outcomes;
  const loc = (k, data) => (data ? globalThis.game?.i18n?.format?.(k, data) : globalThis.game?.i18n?.localize?.(k)) ?? k;
  let totalWeight = 0;
  for (const [idx, out] of (Array.isArray(outcomes) ? outcomes : []).entries()) {
    if (!out) continue;
    // Weights and per-type defaults were normalized by the item model (prepareBaseData).
    totalWeight += outcomeWeight(out);
    // Buff and debuff rows name their catalog entry by identifier, like spell rows.
    out.buffOptions = identifierOptions(context.availableBuffs, out.buffIdentifier, { fallbackLabel: out.name });
    out.debuffOptions = identifierOptions(context.availableDebuffs, out.debuffIdentifier, { fallbackLabel: out.name });
    // Spell and table rows name their document by identifier / uuid.
    out.spellOptions = identifierOptions(context.availableSpells, out.spellIdentifier, { fallbackLabel: out.spellName });
    out.tableOptions = context.availableRollTables.map((t) => ({
      id: t.id, uuid: t.uuid, name: t.name,
      selected: Boolean(out.tableUuid && (out.tableUuid === t.uuid || out.tableUuid === t.id))
    }));
    // A skill_rank row names its skill by identifier.
    out.skillOptions = identifierOptions(context.availableSkills, out.skillIdentifier, { fallbackLabel: out.skillName, blankLabel: '(choose a skill)' });
    // The source chip beside each catalog picker (7.7d)
    out.buffBadge = pickedBadge(out.buffOptions);
    // A Grant Buff row's own Rank and length: a blank Rank and an amount of 0 keep the buff's own
    if (out.type === 'buff') out.buffLasts = buffLastsView(out, idx);
    out.buffRank = outcomeBuffRank(out) || '';
    out.debuffBadge = pickedBadge(out.debuffOptions);
    out.spellBadge = pickedBadge(out.spellOptions);
    out.skillBadge = pickedBadge(out.skillOptions);
    // Stat, type and target selects: flags computed here, not in the template.
    out.statOptions = statOptions(out.stat);
    out.typeIs = { [out.type]: true };
    out.typeOptionsLoot = outcomeTypeOptions(out, 'loot', loc);
    out.typeOptionsGear = outcomeTypeOptions(out, 'gear', loc);
    out.typeOptionsEffect = outcomeTypeOptions(out, 'effect', loc);
    // A restore row: which pool, and whole-pool or a fixed amount (the executor's `outcomeRestore` reading)
    out.resourceOptions = RESTORE_RESOURCES.map((r) => ({ ...r, selected: r.value === String(out.resource || 'mana').toLowerCase() }));
    out.restoreFull = outcomeRestore(out).full;
    out.targetOptions = outcomeTargetOptions(out.targetType);
    // The damage stat select, and the "rolls no damage" warning for dice that are not plain NdM (3.58 D7, 393 a).
    out.damageStatOptions = statOptions(out.damageStat, { blankLabel: 'No stat' });
    out.damageWarn = rollsNoDamage(out.damage);
    // An enchant_item row lists its enchantment templates (the blueprint's editor, without the crafting fields).
    out.isEnchantItem = out.type === ENCHANT_ITEM_OUTCOME;
    if (out.isEnchantItem) {
      out.enchantTableOptions = enchantTableOptions(context.availableEnchantTables ?? context.availableRollTables, out);
      out.enchantTemplatesPath = `system.outcomes.${idx}.enchantments`;
      out.enchantTemplates = buildTemplateViews(out.enchantments, out.enchantTemplatesPath, {
        item: context.item, tagOptions: context.techniqueTagOptions ?? [], damageTypes: context.damageTypes, availableDebuffs: context.availableDebuffs, craft: false
      });
    }
    // A recharge row: its amount (blank = full refill) and the tag query of the items it fits (the editor reads `out.rechargeQuery`)
    out.isRecharge = out.type === RECHARGE_OUTCOME;
    if (out.isRecharge) {
      const recharge = outcomeRecharge(out);
      out.rechargeAmount = recharge.full ? '' : recharge.amount;
      out.rechargeQuery = buildQueryView(recharge.query, `system.outcomes.${idx}.query`);
      out.rechargeTagOptions = context.techniqueTagOptions ?? [];
    }
    // A coat_weapon row: the debuff it lands (blank = Poisoned) and the bonus level it adds to that debuff's round damage.
    out.isCoatWeapon = out.type === COAT_WEAPON_OUTCOME;
    if (out.isCoatWeapon) {
      const poisoned = identifierOptions(context.availableDebuffs, POISONED_IDENTIFIER, { fallbackLabel: POISONED_IDENTIFIER })
        .find((o) => o.value === POISONED_IDENTIFIER)?.label ?? POISONED_IDENTIFIER;
      out.coatDebuffOptions = identifierOptions(context.availableDebuffs, out.debuffIdentifier, {
        fallbackLabel: out.name, blankLabel: loc('COG.Outcome.CoatWeapon.DefaultDebuff', { name: poisoned })
      });
      out.coatBonusLevel = outcomeCoatBonus(out);
    }
    // Any row may be meant for one kind of target (12.43b): its tag query and, on a damage row, the slots it takes.
    out.targetQueryView = buildQueryView(out.targetQuery, `system.outcomes.${idx}.targetQuery`);
    out.targetTagOptions = context.techniqueTagOptions ?? [];
    // An enchant row also names the gear it fits (12.43i).
    if (out.isEnchantItem) out.targetItemQueryView = buildQueryView(out.targetItemQuery, `system.outcomes.${idx}.targetItemQuery`);
    out.isDamageRow = Boolean(out.typeIs.damage);
    if (out.type === 'cure_debuff') out.cureFilterOptions = cureFilterOptions(out, context.availableDebuffs, context.damageTypes);
    out.damageTypeOptions = context.damageTypes.map((dt) => ({
      value: dt, label: dt, selected: String(out.damageType || '').toLowerCase() === dt.toLowerCase()
    }));
  }
  context.outcomesTotalWeight = totalWeight;
  return totalWeight;
}


/** Loot: the type select, scratch-ticket / random-mode flags and the outcome table. */
export function buildLootContext(context) {
  const localize = (key) => globalThis.game?.i18n?.localize?.(key) ?? key;
  context.lootTypeOptions = pickOptions(LOOT_TYPE_CHOICES.map((choice) => ({ id: choice.value, label: localize(choice.labelKey) })), context.system.lootType);
  context.isScratchTicket = isScratchLootType(context.system.lootType);
  context.isRandomMode = context.isScratchTicket || context.system.executionMode === 'random';
  context.executionModeOptions = executionModeOptions(context.system.executionMode, { blankLabel: localize('COG.Loot.Sheet.ModeDefault') });
  buildOutcomesContext(context);
  buildBlueprintContext(context, context.item);
  buildEnchantmentLedgerContext(context, context.item);
}
