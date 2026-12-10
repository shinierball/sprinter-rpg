/**
 * The core value facets, registered at import (the row-kinds pattern): the enchantment ledger, grants, modifier rows
 * (through each kind's `appraise` hook), gear fields, outcomes, base prices and fixed prices. What each effect is worth in
 * bonus level and category is set out in the item worth design; the numbers are the crafting tables'
 * (core pp. 224-228) and the proposed ones of `proposedPrices`.
 *
 * An entry is `{ source, label, bonusLevel, category, use?, uses? }` (an effect), `{ source, label, use: 'base'|'fixed',
 * gold, plain? }` or `{ source, label, unpriced: true }`. `source` names where it came from ('grants[2]').
 */
import { ROW_ARRAYS, rowKindOf, warnRowKindOnce } from '../row-kinds.mjs';
import { registerValueFacet, valueFacetsInOrder } from './value-facets.mjs';
import { enchantmentFactor } from '../../data/rules/crafting-rules.mjs';
import { curveGold, goldToD, healBarsBonus, diceBonusLevel, inherentSpellBonus, tierLevel, SINGLE_USE_SHARE, TABLE_TIER_COUPON_GOLD, HOT_LEVEL_PER_10_ROUNDS, HOT_ROUNDS_UNIT } from '../../data/rules/value-rules.mjs';
import { areaWorth, isDamageOutcome } from './shape-facets.mjs';
import { rowShare, debuffWorth, buffParts, momentShare } from './condition-worth.mjs';
import './effect-facets.mjs';
import { lootBoxTierDef } from '../../data/loot-box-tiers.mjs';
import { JUNK_SALE_GOLD } from '../../data/rules/merchant-rules.mjs';
import { SECONDS_PER_HOUR } from '../time/day-clock.mjs';
import { TIME_UNITS, amountRounds } from '../time/timing.mjs';
import { statName } from '../item-describer/feature-describer.mjs';
import { signed } from '../item-describer/shared.mjs';
import { isJunkItem, itemUsage, CRAFT_TAGS, SPACE_TAGS } from '../tag/tag-mechanics.mjs';
import {
  ENCHANT_ITEM_OUTCOME, COAT_WEAPON_OUTCOME, outcomeHealBars, outcomeRounds, outcomeRestoreRounds, RESTORE_TYPES, outcomeRankBonus, outcomeLearnRank, outcomeStatValue,
  outcomeRestore, outcomeRecharge, RECHARGE_OUTCOME, outcomeCoatBonus, outcomeEnchantments
} from '../loot/outcome-defaults.mjs';

const ITEM_TYPES = Object.freeze(['gear', 'loot']);
export const isItem = (data) => ITEM_TYPES.includes(data?.type);
export const list = (value) => (Array.isArray(value) ? value : []);
export const text = (value) => (typeof value === 'string' ? value.trim() : '');
/** The crafting category an entry, row result or template names: a `CONFIG.COG.enchantmentCategories` id, `other` when blank. */
const categoryOf = ({ category } = {}) => text(category) || 'other';

/** Loot types by what they are worth: no suggestion (treasure), a fixed zero (quest), a base of their own, or the plain base. Loot type ids are those of `LOOT_TYPE_CHOICES`. */
const TREASURE_LOOT_TYPE = 'treasure';
const QUEST_LOOT_TYPE = 'quest';
const CRAFTING_LOOT_TYPE = 'crafting';
const BLUEPRINT_LOOT_TYPE = 'blueprint';
const RECIPE_BOOK_LOOT_TYPE = 'recipe_book';
const BOX_LOOT_TYPE = 'box';

/** The ledger entries of an item and the ids whose rows they price. */
const ledgerOf = (sys) => list(sys?.enchantments);
const ledgerIdsOf = (sys) => new Set(ledgerOf(sys).map((e) => text(e?.id)).filter(Boolean));
/** A row an enchantment wrote carries its ledger id; the entry prices it, so the row is skipped. */
const pricedByLedger = (row, ids) => ids.size > 0 && ids.has(text(row?.enchantment));

export const effect = (source, label, bonusLevel, category, mode = null) => ({ source, label, bonusLevel, category, ...(mode ?? {}) });
const unpricedEntry = (source, label) => ({ source, label, unpriced: true });

/**
 * How an item's effects are used (`itemUsage`, tag-mechanics.mjs). An effect behind a cooldown or a recharge is not used up, so
 * it lasts (Table 46 prices the Restore and Recovery Buffs "with cooldown"); a reusable item (no charges, no cooldown, no
 * consumable tag) is used without limit, so it lasts too. Each of these is used by an action: `activated` marks it. Otherwise
 * the effect is used once a unit, once a charge when the item holds charges and none come back.
 */
function useModeOf(data) {
  const sys = data?.system;
  const cooldown = sys?.cooldown;
  const hasCooldown = Number(cooldown?.value) > 0 && Boolean(text(cooldown?.unit));
  const usage = itemUsage(data);
  if (hasCooldown || Boolean(text(sys?.charges?.recharge?.unit)) || usage === 'reusable') return { use: 'lasting', uses: 1, activated: true };
  const max = Math.floor(Number(sys?.charges?.max));
  return { use: 'single', uses: max > 0 ? max : 1 };
}

/** A cooldown in hours when it is a plain time (a `scaleBy` of the Rank multiplies it); null for no cooldown or one that is not a time. */
function cooldownHours(cooldown, rank) {
  const unit = TIME_UNITS[text(cooldown?.unit)];
  const value = Number(cooldown?.value);
  if (!unit || unit.kind !== 'time' || !(value > 0)) return null;
  const scaled = cooldown?.scaleBy?.source === 'rank' ? value * rank : value;
  return (scaled * unit.seconds) / SECONDS_PER_HOUR;
}

/** A rank raise to Rank N is priced at N over this many bonus levels. */
const RANK_RAISE_DIVISOR = 2;

const passiveOrActive = (check) => (check === 'passive' ? 'passive' : 'active');

// --- ledger -----------------------------------------------------------------------------------------------------------

registerValueFacet({
  id: 'ledger',
  order: 10,
  appraise(data) {
    if (!isItem(data)) return null;
    const out = [];
    ledgerOf(data.system).forEach((entry, i) => {
      const source = `enchantments[${i}]`;
      const label = text(entry?.label) || text(entry?.property) || 'Enchantment';
      if (entry?.expiresAt !== null && entry?.expiresAt !== undefined) return;
      if (entry?.pending === true) { out.push(unpricedEntry(source, label)); return; }
      out.push(effect(source, label, Number(entry?.bonusLevel) || 0, categoryOf(entry ?? {})));
    });
    return out;
  }
});

// --- grants -----------------------------------------------------------------------------------------------------------

/** The Floor a Stat row that reads the Floor is priced at: the lowest, where it adds 1. */
const STAT_FLOOR_PRICED_AT = 1;

/** A Stat grant's part label as the item sheet reads it: "+3 Strength", "+10% Strength", or both. */
function statGrantLabel(grant) {
  const name = statName(text(grant.stat));
  const flat = Number(grant.value) || 0;
  const percent = Number(grant.percent) || 0;
  const parts = [];
  if (grant.valueFrom === 'floor') parts.push(`+Floor ${name}`);
  else if (flat !== 0) parts.push(`${signed(flat)} ${name}`);
  if (percent !== 0) parts.push(`${signed(percent)}% ${name}`);
  return parts.join(', ') || name;
}

registerValueFacet({
  id: 'grants',
  order: 20,
  appraise(data, ctx) {
    if (!isItem(data)) return null;
    const ids = ledgerIdsOf(data.system);
    const out = [];
    list(data.system?.grants).forEach((grant, i) => {
      if (!grant || pricedByLedger(grant, ids)) return;
      const source = `grants[${i}]`;
      const kind = text(grant.kind);
      const label = text(grant.label) || (kind === 'stat' ? statGrantLabel(grant) : `${kind} ${text(grant.identifier) || text(grant.tag)}`.trim());
      if (kind === 'stat') {
        // A row that reads the Floor is priced at its value on Floor 1
        const level = (grant.valueFrom === 'floor' ? STAT_FLOOR_PRICED_AT : Number(grant.value) || 0) + (Number(grant.percent) || 0);
        if (level !== 0) out.push(effect(source, label, level, 'stat'));
      } else if (kind === 'skill') {
        const rank = Number(grant.value) || Number(grant.rank) || 0;
        const level = rank * (grant.mode === 'choice' ? Math.max(1, Number(grant.count) || 1) : 1);
        if (level !== 0) out.push(effect(source, label, level, passiveOrActive(ctx.skillCheckType(text(grant.identifier) || text(grant.uuid)))));
      } else if (kind === 'spell') {
        const rank = Math.max(1, Math.floor(Number(grant.rank)) || 1);
        const hours = cooldownHours(grant.cooldown, rank);
        out.push(effect(source, label, inherentSpellBonus({ rank, hours }), passiveOrActive(ctx.spellCheckType(text(grant.identifier) || text(grant.uuid)))));
      } else if (kind === 'skill_use') {
        // A limited use of a Skill, priced as a granted spell use is: its Rank (the row's, whatever `rankFrom` says) and cooldown
        const rank = Math.max(1, Math.floor(Number(grant.rank)) || 1);
        const hours = cooldownHours(grant.cooldown, rank);
        out.push(effect(source, label, inherentSpellBonus({ rank, hours }), passiveOrActive(ctx.skillCheckType(text(grant.identifier) || text(grant.uuid)))));
      } else if (kind === 'rank_bonus') {
        const level = (Number(grant.value) || 0) * ctx.prices.groupSkillFactor;
        if (level !== 0) out.push(effect(source, label, level, 'active'));
      } else if (kind === 'rank_cap') {
        // Raising one named Skill's cap is a minor benefit; a group or a query of Skills an extreme one (core pp. 159-160).
        const wide = grant.mode === 'choice' || !text(grant.identifier);
        out.push(effect(source, label, tierLevel(wide ? 'extreme' : 'minor', ctx.prices), 'other'));
      } else if (kind === 'rank_raise') {
        // Raises owned Skills to at least Rank N: half a Rank a point of N, dearer for a group (it raises, it does not add).
        const floor = Math.max(0, Number(grant.floor) || Number(grant.value) || 0);
        const wide = !text(grant.identifier);
        out.push(effect(source, label, (floor / RANK_RAISE_DIVISOR) * (wide ? ctx.prices.groupSkillFactor : 1), 'active'));
      } else {
        out.push(unpricedEntry(source, label));
      }
    });
    return out;
  }
});

// --- modifier rows ----------------------------------------------------------------------------------------------------

/** A row's compact line from its kind's `summarize`, or '' when the kind has none or it throws. */
function summaryOf(def, row) {
  if (typeof def?.summarize !== 'function') return '';
  try { return text(def.summarize(row)); } catch { return ''; }
}

/** One row's entries: its kind's `appraise` hook, or unpriced when the kind has none or the hook throws or declines. */
export function appraiseRow(arrayKey, row, source, ctx, share = 1) {
  const { id, def, error } = rowKindOf(arrayKey, row);
  const label = text(row?.label) || summaryOf(def, row) || id;
  if (error || typeof def?.appraise !== 'function') return [unpricedEntry(source, label)];
  let result;
  try {
    result = def.appraise(row, ctx);
  } catch (err) {
    warnRowKindOnce(arrayKey, id, 'throw', String(err?.message ?? err));
    return [unpricedEntry(source, label)];
  }
  const entries = (Array.isArray(result) ? result : [result]).filter(Boolean);
  if (!entries.length) return [unpricedEntry(source, label)];
  return entries.map((e) => (Number.isFinite(Number(e.bonusLevel))
    ? effect(source, text(e.label) || label, Number(e.bonusLevel) * share, categoryOf(e), e.use === 'single' ? { use: 'single', uses: e.uses } : null)
    : unpricedEntry(source, label)));
}

registerValueFacet({
  id: 'rows',
  order: 30,
  appraise(data, ctx) {
    if (!isItem(data)) return null;
    const ids = ledgerIdsOf(data.system);
    const out = [];
    for (const [arrayKey, array] of Object.entries(ROW_ARRAYS)) {
      if (array.modifierRows === false) continue;
      list(data.system?.[arrayKey]).forEach((row, i) => {
        if (!row || pricedByLedger(row, ids)) return;
        // A row switched off adds nothing; a conditioned row takes the share of how often its condition holds.
        const share = rowShare(row, ctx.prices);
        if (share > 0) out.push(...appraiseRow(arrayKey, row, `${arrayKey}[${i}]`, ctx, share));
      });
    }
    // An Amazing Success trigger is not a row kind: a debuff one is worth that debuff's level (core p. 224, the reference
    // moment); a narrative one is text, so it stays unpriced.
    list(data.system?.asTriggers).forEach((row, i) => {
      if (!row || pricedByLedger(row, ids)) return;
      const source = `asTriggers[${i}]`;
      const label = text(row.label) || 'Amazing Success trigger';
      const worth = text(row.type) === 'debuff' ? debuffWorth(row.identifier, ctx) : null;
      if (!worth) { out.push(unpricedEntry(source, label)); return; }
      const bonus = Math.max(0, Math.floor(Number(row.roundDamageBonus)) || 0);
      const share = momentShare('amazing', ctx.prices);
      out.push(effect(source, `${worth.label} on an Amazing Success`, (worth.level + bonus) * share, 'other', { note: `Debuff level ${Number((worth.level + bonus).toFixed(2))} x ${share} for landing on an Amazing Success` }));
    });
    return out;
  }
});

// --- gear fields ------------------------------------------------------------------------------------------------------

registerValueFacet({
  id: 'gearFields',
  order: 40,
  appraise(data, ctx) {
    if (data?.type !== 'gear') return null;
    const sys = data.system ?? {};
    const out = [];
    const dr = Number(sys.drBonus) || 0;
    if (dr !== 0) out.push(effect('drBonus', 'DR', dr, 'passive'));
    // A gear item's built-in spell is an inherent Spell at the Rank written on the item.
    if (text(sys.spellIdentifier)) {
      const label = text(sys.spellName) || text(sys.spellIdentifier);
      const rank = Math.floor(Number(sys.spellRank)) || 0;
      if (rank >= 1) out.push(effect('spellIdentifier', label, inherentSpellBonus({ rank, hours: cooldownHours(sys.cooldown, rank) }), passiveOrActive(ctx.spellCheckType(text(sys.spellIdentifier)))));
      // No Rank on the item: it is cast at its owner's, never less than Rank 1, so that is the least it is worth.
      else out.push(effect('spellIdentifier', `${label} at its owner's Rank`, inherentSpellBonus({ rank: 1, hours: cooldownHours(sys.cooldown, 1) }), passiveOrActive(ctx.spellCheckType(text(sys.spellIdentifier)))));
    }
    return out;
  }
});

// --- outcomes (what using the item does) ------------------------------------------------------------------------------

const HEAL_TYPES = new Set(['heal', 'heal_bars']);
const PERMANENT_DURATION = 'permanent';

/** How long a `buff` outcome's buff runs: the outcome's own duration when it names a type, else the buff's; `rounds` is 0 when that time has no length. */
function buffOutcomeDuration(outcome, ctx) {
  const own = text(outcome?.duration?.type) ? outcome.duration : null;
  const config = own ?? ctx.conditionOf('buffs', text(outcome?.buffIdentifier))?.system?.durationConfig;
  const type = text(config?.type);
  return { permanent: type === PERMANENT_DURATION, rounds: amountRounds(type, config?.value) ?? 0 };
}
const HOT_TYPES = new Set(['heal_over_time', 'hot']);

function mendLevel(out, prices) {
  const severity = text(out?.injurySeverity) || text(out?.severity) || 'minor';
  if (severity === 'all') return prices.mendAll;
  if (severity === 'major' || severity === 'worst') return prices.mendMajor;
  return prices.mendMinor;
}

/** A damage outcome's dice plus the level of the item's area as an explosive (core p. 226). */
function damageOutcomeLevel(out, data, defaultDice) {
  return diceBonusLevel(text(out?.damage) || defaultDice) + (areaWorth(data)?.level ?? 0);
}

/** The facets that price what a roll table's result item is worth when it is used (its effects, not its base price). */
const TABLE_RESULT_FACETS = new Set(['grants', 'rows', 'gearFields', 'outcomes']);

/**
 * A roll table outcome is worth the mean of what its results are worth in gold, each by its chance (the table's weights): a
 * result is priced as an item of its own (its effects, one use of a used-up one), and the outcome carries the level whose
 * price equals that mean. A result that names no item the world holds in full, a table the world cannot resolve, or one
 * nested inside a named document is unpriced.
 */
function rollTableEntries(source, label, outcome, ctx, mode) {
  const results = (ctx.depth ?? 0) < 1 ? ctx.tableResults(text(outcome.tableUuid) || text(outcome.tableId)) : null;
  const total = list(results).reduce((sum, r) => sum + Math.max(0, Number(r?.weight) || 0), 0);
  if (!results?.length || !(total > 0) || results.some((r) => !r?.data || !isItem(r.data))) return [unpricedEntry(source, label)];
  const inner = { ...ctx, depth: (ctx.depth ?? 0) + 1 };
  let mean = 0;
  for (const { weight, data } of results) {
    const share = Math.max(0, Number(weight) || 0) / total;
    if (!(share > 0)) continue;
    let lastingD = 0;
    let usedGold = 0;
    for (const facet of valueFacetsInOrder()) {
      if (!TABLE_RESULT_FACETS.has(facet.id)) continue;
      let parts;
      try { parts = facet.appraise(data, inner) ?? []; } catch { parts = []; }
      for (const part of parts) {
        if (!part || part.unpriced || !Number.isFinite(Number(part.bonusLevel))) continue;
        const d = Number(part.bonusLevel) * enchantmentFactor(categoryOf(part));
        if (part.use === 'single') usedGold += curveGold(d) * SINGLE_USE_SHARE * Math.max(1, Math.floor(Number(part.uses)) || 1);
        else lastingD += d;
      }
    }
    mean += share * (curveGold(lastingD) + usedGold);
  }
  if (!(mean > 0)) return [unpricedEntry(source, label)];
  // The level whose price (one use, or lasting) is that mean, in the category `other`.
  const perUse = mode.use === 'single' ? SINGLE_USE_SHARE * (mode.uses ?? 1) : 1;
  const level = goldToD(mean / perUse) / enchantmentFactor('other');
  return [effect(source, `${label}: mean of ${results.length} results`, level, 'other', { ...mode, note: `Each result priced alone, weighted by its chance, averaging ${Math.round(mean)} gold` })];
}

registerValueFacet({
  id: 'outcomes',
  order: 50,
  appraise(data, ctx) {
    if (!isItem(data)) return null;
    const sys = data.system ?? {};
    const mode = useModeOf(data);
    const lasting = { use: 'lasting', uses: 1 };
    const outcomes = list(sys.outcomes);
    const out = [];
    // A heal and a mend on one item are one potion: their levels add into the heal's one used-up effect (a supreme potion, 8 Bars
    // and a minor Injury, is +10). A mend with no heal beside it is priced alone.
    const firstHeal = outcomes.findIndex((o) => HEAL_TYPES.has(text(o?.type).toLowerCase()));
    const mendWithHeal = firstHeal < 0 ? 0 : outcomes.filter((o) => text(o?.type).toLowerCase() === 'mend_injury').reduce((sum, o) => sum + mendLevel(o, ctx.prices), 0);
    outcomes.forEach((o, i) => {
      if (!o || typeof o !== 'object') return;
      const source = `outcomes[${i}]`;
      const type = text(o.type).toLowerCase();
      const label = text(o.name) || type;
      if (HEAL_TYPES.has(type)) {
        out.push(effect(source, label, healBarsBonus(outcomeHealBars(o)) + (i === firstHeal ? mendWithHeal : 0), 'other', mode));
      } else if (HOT_TYPES.has(type)) {
        out.push(effect(source, label, (HOT_LEVEL_PER_10_ROUNDS * outcomeRounds(o)) / HOT_ROUNDS_UNIT, 'other', mode));
      } else if (RESTORE_TYPES.has(type)) {
        // A restore spread over rounds is priced like a heal over time (Table 46: +4 at 10 rounds); a full restore has no spread
        const restoreRounds = outcomeRestoreRounds(o);
        const level = outcomeRestore(o).full ? 2 : restoreRounds > 0 ? (HOT_LEVEL_PER_10_ROUNDS * restoreRounds) / HOT_ROUNDS_UNIT : 1;
        out.push(effect(source, label, level, 'other', mode));
      } else if (type === 'mend_injury') {
        if (firstHeal < 0) out.push(effect(source, label, mendLevel(o, ctx.prices), 'other', mode));
      } else if (type === RECHARGE_OUTCOME) {
        out.push(effect(source, label, outcomeRecharge(o).full ? 2 : 1, 'other', mode));
      } else if (type === 'roll_table') {
        out.push(...rollTableEntries(source, label, o, ctx, mode));
      } else if (type === 'cure_debuff') {
        out.push(effect(source, label, 3, 'other', mode));
      } else if (isDamageOutcome(o)) {
        // A row in slots (12.43b) is worth the same slots healed (Table 46); the dice are ignored.
        const slots = type === 'damage' ? Math.floor(Number(o.bars)) : 0;
        const level = slots > 0 ? healBarsBonus(slots) : damageOutcomeLevel(o, data, type === 'damage' ? '1d6' : '');
        out.push(level > 0 ? effect(source, label, level, 'other', mode) : unpricedEntry(source, label));
      } else if (type === 'debuff') {
        const worth = debuffWorth(o.debuffIdentifier, ctx);
        out.push(worth ? effect(source, worth.label, worth.level, 'other', mode) : unpricedEntry(source, label));
      } else if (type === 'buff') {
        // A permanent buff is a lasting change (as a permanent Stat is); another is used up for the time it runs
        const duration = buffOutcomeDuration(o, ctx);
        const buff = buffParts(o.buffIdentifier, ctx, { rounds: duration.permanent ? null : duration.rounds });
        if (!buff) out.push(unpricedEntry(source, label));
        else {
          const buffMode = duration.permanent ? lasting : mode;
          buff.parts.forEach(({ label: partLabel, bonusLevel, category }) => out.push(effect(source, `${buff.label}: ${partLabel}`, bonusLevel, category, buffMode)));
          buff.unpriced.forEach(({ label: entryLabel }) => out.push(unpricedEntry(source, `${buff.label}: ${entryLabel}`)));
        }
      } else if (type === 'spell') {
        const rank = Math.max(1, Math.floor(Number(o.spellRank)) || 1);
        out.push(effect(source, label, rank, passiveOrActive(ctx.spellCheckType(text(o.spellIdentifier))), mode));
      } else if (type === 'skill_rank') {
        out.push(effect(source, label, outcomeRankBonus(o), passiveOrActive(ctx.skillCheckType(text(o.skillIdentifier))), lasting));
      } else if (type === 'stat_permanent') {
        out.push(effect(source, label, outcomeStatValue(o), 'stat', lasting));
      } else if (type === 'learn_spell') {
        out.push(effect(source, label, outcomeLearnRank(o), passiveOrActive(ctx.spellCheckType(text(o.spellIdentifier))), lasting));
      } else if (type === ENCHANT_ITEM_OUTCOME) {
        outcomeEnchantments(o).forEach((template, t) => out.push(effect(`${source}.enchantments[${t}]`, template.label || label, template.bonusLevel, categoryOf(template), lasting)));
      } else if (type === COAT_WEAPON_OUTCOME) {
        out.push(effect(source, label, outcomeCoatBonus(o), 'other', mode));
      } else {
        out.push(unpricedEntry(source, label));
      }
    });
    // A scroll or a wand names its spell on the item (no outcome rows): cast at the Rank written on it.
    if (data.type === 'loot' && !outcomes.length && text(sys.spellIdentifier)) {
      const rank = Math.max(1, Math.floor(Number(sys.spellRank)) || 1);
      out.push(effect('spellIdentifier', text(sys.spellName) || text(sys.spellIdentifier), rank, passiveOrActive(ctx.spellCheckType(text(sys.spellIdentifier))), mode));
    }
    return out;
  }
});

// --- base prices ------------------------------------------------------------------------------------------------------

registerValueFacet({
  id: 'base',
  order: 90,
  appraise(data, ctx) {
    if (data?.type === 'gear') return [{ source: 'base', label: 'Gear', use: 'base', gold: ctx.prices.gearBase }];
    if (data?.type !== 'loot' || isJunkItem(data)) return null;
    const lootType = text(data.system?.lootType) || 'consumable';
    if (lootType === TREASURE_LOOT_TYPE) return [unpricedEntry('base', 'Treasure')];
    if (lootType === QUEST_LOOT_TYPE || lootType === BOX_LOOT_TYPE) return null;
    const gold = lootType === CRAFTING_LOOT_TYPE ? ctx.prices.craftingMaterialBase : ctx.prices.plainLootBase;
    return [{ source: 'base', label: 'Loot', use: 'base', gold, plain: true }];
  }
});

// --- fixed prices -----------------------------------------------------------------------------------------------------

/** What a blueprint's steps would make (their summed D through the curve), a share of which the blueprint is worth. */
function blueprintGold(blueprint, prices) {
  const d = list(blueprint?.enchantments).reduce((sum, t) => sum + (Number(t?.bonusLevel) || 0) * enchantmentFactor(categoryOf(t ?? {})), 0);
  return curveGold(d) * prices.blueprintShare;
}

/** The mean of an inclusive [min, max] range. */
const middle = (range) => (Number(range[0]) + Number(range[1])) / 2;

/** A box tier's typical magic item: its rolls times the mean D of a Skill or a Stat option at the middle of the tier's X values. */
function boxMagicD(magicItem) {
  if (!magicItem || !(magicItem.rolls > 0)) return 0;
  const options = [];
  if (Array.isArray(magicItem.skill)) options.push(middle(magicItem.skill) * enchantmentFactor('active'));
  if (magicItem.stat) {
    const level = Array.isArray(magicItem.stat.range) ? middle(magicItem.stat.range) : Number(magicItem.stat.percent) || 0;
    options.push(level * enchantmentFactor('stat'));
  }
  if (!options.length) return 0;
  return magicItem.rolls * (options.reduce((a, b) => a + b, 0) / options.length);
}

registerValueFacet({
  id: 'fixed',
  order: 95,
  appraise(data, ctx) {
    if (data?.type !== 'loot') return null;
    const sys = data.system ?? {};
    const tags = list(sys.tags);
    const lootType = text(sys.lootType) || 'consumable';
    const out = [];
    if (isJunkItem(data)) out.push({ source: 'fixed', label: 'Misc. Junk', use: 'fixed', gold: JUNK_SALE_GOLD });
    if (lootType === QUEST_LOOT_TYPE) out.push({ source: 'fixed', label: 'Quest item', use: 'fixed', gold: ctx.prices.questItem });
    if (tags.includes(CRAFT_TAGS.coupon)) out.push({ source: 'fixed', label: 'Table tier coupon', use: 'fixed', gold: TABLE_TIER_COUPON_GOLD });
    if (tags.includes(SPACE_TAGS.couponRank)) {
      if (Number.isFinite(Number(ctx.spaceRules?.couponPrice))) out.push({ source: 'fixed', label: 'Space rank coupon', use: 'fixed', gold: Number(ctx.spaceRules.couponPrice) });
      else out.push(unpricedEntry('fixed', 'Space rank coupon'));
    }
    if (lootType === BOX_LOOT_TYPE) {
      const tier = lootBoxTierDef(sys.box?.tier);
      const average = tier.goldFormula ? Number(ctx.formulaAverage(tier.goldFormula)) || 0 : 0;
      const gold = average + curveGold(boxMagicD(tier.magicItem)) + ctx.prices.gearBase;
      out.push({ source: 'fixed', label: `${tier.label} box`, use: 'fixed', gold });
    }
    if (lootType === BLUEPRINT_LOOT_TYPE) {
      const gold = blueprintGold(sys.blueprint, ctx.prices);
      if (gold > 0) out.push({ source: 'fixed', label: 'Blueprint', use: 'fixed', gold });
    }
    if (lootType === RECIPE_BOOK_LOOT_TYPE) {
      const gold = list(sys.book?.recipes).reduce((sum, recipe) => sum + blueprintGold(recipe?.blueprint, ctx.prices), 0);
      if (gold > 0) out.push({ source: 'fixed', label: 'Recipe book', use: 'fixed', gold });
    }
    return out;
  }
});
