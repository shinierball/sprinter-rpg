/**
 * The condition and interrupt readers of the combat simulator's snapshot (8.5.6, 8.2.1): the debuffs an option can inflict
 * (read once from the catalog), the debuffs a combatant already carries, the resistances a round-end tick meets, and the
 * Taunt, Catcher and Intervene options. Read-only; every number comes from the function the live play calls.
 */
import { findConditionEntry } from '../../../content/catalog-lookup.mjs';
import { collectOnHitEffects } from '../../../utils/attack/on-hit.mjs';
import { getItemAllTags } from '../../active-tags.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../../utils/tag/tag-behaviour.mjs';
import { kindOf } from '../../../utils/row-kinds/registry.mjs';
import { debuffRoundBonus } from '../../combat-round-end.mjs';
import { debuffInForce } from '../../../utils/effects/debuff-force.mjs';
import { isEffectPaused } from '../../../utils/effects/gear-suppression.mjs';
import { buildRollContext, serializeRollContext, actionTagsOf } from '../../../utils/roll/roll-context.mjs';
import { collectCheckModifiers } from '../../../utils/roll/damage-modifiers.mjs';
import { getAssistSpec } from '../../../utils/roll/check-assists.mjs';
import { skillRankParts } from '../../actor/skill-roll.mjs';
import { TARGET_VIA } from '../../../utils/combat/declared-attacks.mjs';
import { BAND_FEET } from '../../../utils/combat-sim/bands.mjs';
import { readEffectFormula } from '../../../utils/damage/effect-formula.mjs';
import { parseDiceSum } from '../../../utils/rng.mjs';
import { durationRounds } from '../../../utils/time/durations.mjs';
import { NEXT_ACTION_UNIT, NEXT_CHECK_UNIT } from '../../../utils/time/timing.mjs';

/** The rule flags a debuff in force can carry that the engine reads (8.5.6): the Action flags. */
const CONDITION_FLAGS = [
  RULE_FLAGS.noActions, RULE_FLAGS.forfeitsAction, RULE_FLAGS.onlyAttackMove, RULE_FLAGS.noMove, RULE_FLAGS.noCast, RULE_FLAGS.noHealing
];
/** A Taunt's and a Catcher's reach in feet when the entry names none (8.4.1: 30 ft; adjacent allies, 15 ft). */
const TAUNT_DEFAULT_RANGE_FEET = 30;
const CATCHER_DEFAULT_RANGE_FEET = 15;
/** The type a debuff's round damage has when it names none (as the live round end). */
const DEFAULT_TICK_TYPE = 'Physical';

const sysOf = (doc) => doc?.system ?? {};
const num = (v) => Number(v) || 0;
const rowsOf = (doc, key) => (Array.isArray(sysOf(doc)[key]) ? sysOf(doc)[key] : []);
const hasCondition = (row) => ['all', 'any', 'none'].some((k) => Array.isArray(row?.condition?.[k]) && row.condition[k].length > 0);
/** A `checkModifiers` row the engine reads: a flat bonus with no dice, no Stat, no condition (8.5.6). */
const isFlatCheckRow = (row) => kindOf('checkModifiers', row) === 'bonus' && !row.disabled && !row.dice && !row.stat && !hasCondition(row);

/** Whether a debuff carries anything beyond what the engine reads (a row, a limb change, an escape): listed `debuff-rows`. */
function hasUnreadRows(def) {
  const sys = sysOf(def);
  const rows = ['damageModifiers', 'defenseModifiers', 'attackModifiers', 'vehicleModifiers', 'manaCostModifiers', 'recoveryModifiers', 'statSubstitutions', 'reactions']
    .some((key) => rowsOf(def, key).length > 0);
  const checks = rowsOf(def, 'checkModifiers').some((row) => !isFlatCheckRow(row));
  const limbs = Object.values(sys.limbModifiers ?? {}).some((v) => num(v) !== 0);
  // A duration the engine cannot count in rounds (the bearer's next Action or Check) lasts the fight, so it is listed too
  const roundless = [NEXT_ACTION_UNIT, NEXT_CHECK_UNIT].includes(sys.durationConfig?.type);
  return rows || checks || limbs || roundless || Boolean(sys.escape?.mode) || Boolean(sys.transform);
}

/** The rounds a debuff lasts: its `rounds` duration (the rounds left, for one in force), else the whole fight. */
function roundsOf(def) {
  const cfg = sysOf(def).durationConfig ?? {};
  if (cfg.type !== 'rounds') return null;
  return num(cfg.remainingRounds) > 0 ? num(cfg.remainingRounds) : Math.max(1, durationRounds(cfg));
}

/**
 * A debuff (a catalog entry or an owned item) as the plain condition the engine runs.
 * @param {object} def a debuff document or catalog entry
 * @param {string} ref the reference the option names (or the item's identifier)
 * @returns {import('../../../utils/combat-sim/conditions.mjs').SimCondition & { name: string }}
 */
function conditionOf(def, ref) {
  const sys = sysOf(def);
  const formula = String(sys.damagePerRound ?? '').trim();
  const tags = getItemAllTags(def);
  return {
    id: String(sys.identifier || ref), name: String(def.name ?? ''), rounds: roundsOf(def), damageType: String(sys.damageType ?? ''),
    tick: formula ? { formula, type: String(sys.damageType || DEFAULT_TICK_TYPE), bonus: debuffRoundBonus(def) } : null,
    flags: CONDITION_FLAGS.filter((flag) => hasRuleFlag(tags, flag)),
    flatCheck: rowsOf(def, 'checkModifiers').filter(isFlatCheckRow).reduce((sum, row) => sum + num(row.value), 0)
  };
}

/**
 * What an item's On Hit block lands, in the lists the engine reads (every `all`-mode list); `pickOne` lists, lethal riders,
 * lifesteal and dispel are not played (`hasUnplayedRiders`, listed `on-hit-riders`).
 * @returns {{ debuffs: string[], evadeFail: Array<{ ref: string, degree: string }>, slotLoss: Array<{ ref: string, minSlotsLost: number }>, crit: string[] }|null}
 */
export function onHitOf(item, rank) {
  const found = collectOnHitEffects({ sources: [{ item, rank }] });
  const out = {
    debuffs: [...found.debuffs],
    evadeFail: found.evadeFail.filter((e) => e.group === '').map(({ ref, degree }) => ({ ref, degree })),
    slotLoss: found.slotLoss.filter((e) => e.group === '').map(({ ref, minSlotsLost }) => ({ ref, minSlotsLost })),
    crit: [...found.crit]
  };
  return out.debuffs.length || out.evadeFail.length || out.slotLoss.length || out.crit.length ? out : null;
}

/**
 * Whether an item's On Hit block, at its Rank, holds a rider the engine does not land: a `pickOne` list, a lethal list,
 * lifesteal or dispel. Judged by the live collector, so every Rank gate applies.
 */
export function hasUnplayedRiders(item, rank) {
  const found = collectOnHitEffects({ sources: [{ item, rank }] });
  return found.debuffPick.length > 0 || found.lethal.length > 0 || found.lifesteal.length > 0 || found.dispel.length > 0
    || found.evadeFail.some((e) => e.group !== '') || found.slotLoss.some((e) => e.group !== '');
}

/** The references an option's On Hit lists name. */
const onHitRefs = (onHit) => (onHit ? [...onHit.debuffs, ...onHit.evadeFail.map((e) => e.ref), ...onHit.slotLoss.map((e) => e.ref), ...onHit.crit] : []);

/**
 * The catalog entry of every debuff the actor's options can inflict, as conditions keyed by the reference the option names.
 * A reference the catalog cannot resolve is left out (the engine lands nothing for it).
 * @returns {Record<string, object>}
 */
export function conditionCatalogOf(options) {
  const out = {};
  for (const ref of new Set(options.flatMap((o) => onHitRefs(o.onHit)))) {
    const def = findConditionEntry('debuffs', ref);
    if (def) out[ref] = { condition: conditionOf(def, ref), unread: hasUnreadRows(def) };
  }
  return out;
}

/**
 * The debuffs a combatant carries now (in force, not paused), as conditions.
 * @returns {Array<{ condition: object, def: object, unread: boolean }>} `def` is the owned item
 */
export function conditionsInForce(actor) {
  const paused = isEffectPaused(actor);
  return Array.from(actor.items ?? []).filter((i) => i.type === 'debuff' && debuffInForce(i, { paused })).map((i) => ({ condition: conditionOf(i, i.id), def: i, unread: hasUnreadRows(i) }));
}

/** The formula a condition's round damage reads, `null` when its remainder is not a sum of dice and whole numbers (listed `dice-formula`). */
export function unreadableTick(condition, hpPerBar) {
  if (!condition.tick) return null;
  const read = readEffectFormula(condition.tick.formula, { floor: 1, hpPerBar });
  return 'expression' in read && !parseDiceSum(read.expression) ? condition.tick.formula : null;
}

/**
 * What a round-end tick of one debuff meets on its holder (p. 96: DR does not reduce a tick; a Resistance or an Immunity to
 * its damage type does): the reduction of the debuff's damage type, judged with no attacker and the debuff as the item, as the live round end does.
 * @param {object} holder the actor that carries (or would carry) the debuff
 * @param {object} def the debuff document or catalog entry
 * @returns {{ reductions: Record<string, object> }}
 */
export function tickRowOf(holder, def, reductionOf) {
  const type = String(sysOf(def).damageType || DEFAULT_TICK_TYPE);
  const rollContext = serializeRollContext(buildRollContext({ actor: null, phase: 'damage', item: def, other: null }));
  const defense = buildRollContext({ actor: holder, phase: 'defense', tags: actionTagsOf(rollContext), other: null, otherRole: 'attacker' });
  return { reductions: { [type]: reductionOf(holder.getDamageReduction(type, defense)) } };
}

/**
 * The tick row (`tickRowOf`) of every debuff with round damage that an attack option can land on `target`, by the reference
 * the option names. The engine hands the row to the target when the debuff lands.
 * @returns {Record<string, { reductions: Record<string, object> }>}
 */
export function onHitTickRows(target, option, reductionOf) {
  const rows = {};
  for (const ref of new Set(onHitRefs(option.onHit))) {
    const def = findConditionEntry('debuffs', ref);
    if (def && String(sysOf(def).damagePerRound ?? '').trim()) rows[ref] = tickRowOf(target, def, reductionOf);
  }
  return rows;
}

/** An interrupt's reach in feet: its own range, or the far band when unlimited, or the default of its kind. */
function rangeOf(entry, fallback) {
  const range = entry.range ?? {};
  if (range.unlimited) return { feet: BAND_FEET.far };
  return { feet: num(range.feet) > 0 ? num(range.feet) : fallback };
}

/**
 * What a skill check of the actor's adds as one flat figure: the skill's total and the flat check rows; `dropsRows` when dice rows
 * or Advantage on the check are left out of it.
 * @param {object} actor
 * @param {object} item the skill
 * @param {{ tags?: string[] }} [context] tags the check's context carries (a pet check's `pet.check.<kind>`, as the live roll adds)
 * @returns {{ checkFlat: number, dropsRows: boolean }}
 */
export function skillCheckFlat(actor, item, { tags = [] } = {}) {
  const stat = String(sysOf(item).stat || 'str').toLowerCase();
  const context = buildRollContext({ actor, phase: 'check', item, check: ['skill'], stat, other: null, tags });
  const rows = collectCheckModifiers(actor, context);
  const advantage = actor.getRollAdvantageState?.({ rollType: 'skill', stat, item, isUntrained: false, rollContext: context });
  return { checkFlat: skillRankParts(actor, item).totalSkill + rows.flatBonus, dropsRows: rows.diceParts.length > 0 || num(advantage?.net) !== 0 };
}

/**
 * The Taunt, Catcher and Intervene options of an actor, from its interrupt list (`getAvailableInterrupts`, with every Action
 * left, so only what the actor owns is read).
 * @returns {object[]} sim options of kind `taunt`, `catcher`, `intervene`
 */
export function interruptOptionsOf(actor) {
  const list = actor.getAvailableInterrupts?.({ actionsSpent: 0, actionsMax: 99, evadeCovered: false }) ?? [];
  const out = [];
  for (const entry of list) {
    const item = entry.item;
    if (!item || item.type === 'loot' || !entry.itemId) continue;
    // A free interrupt (a rank break's `actionCost: 0`) spends no Action
    const base = { itemId: entry.itemId, ...(num(entry.manaCost) > 0 ? { manaCost: num(entry.manaCost) } : {}), ...(entry.isFree === true ? { isFree: true } : {}) };
    if (entry.interceptMode === TARGET_VIA.REDIRECT) {
      // The check is a flat figure: dice rows and Advantage or Disadvantage on it are dropped (listed `taunt-check-rows`)
      const { checkFlat, dropsRows } = skillCheckFlat(actor, item);
      out.push({ kind: 'taunt', key: `taunt:${entry.itemId}`, actionType: 'taunt', checkFlat, range: rangeOf(entry, TAUNT_DEFAULT_RANGE_FEET), ...(dropsRows ? { dropsCheckRows: true } : {}), ...base });
    } else if (entry.interceptMode === TARGET_VIA.INTERCEPT) {
      out.push({
        kind: 'catcher', key: `catcher:${entry.itemId}`, actionType: 'catcher', drBonus: num(entry.drBonus), ignoreDebuffs: entry.ignoreDebuffs === true,
        notVsArea: entry.notVsArea === true, range: rangeOf(entry, CATCHER_DEFAULT_RANGE_FEET), ...base
      });
    } else {
      const spec = getAssistSpec(item);
      if (spec.valid && spec.moment === 'check') out.push({ kind: 'intervene', key: `intervene:${entry.itemId}`, actionType: 'intervene', assistFormula: spec.formula, ...base });
    }
  }
  return out;
}
