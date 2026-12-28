/**
 * The combat simulator's reader: turns live actors into the plain `SimActor` data the pure engine runs on (`simSnapshot`),
 * and works out, once per (attacker, attack, target), the numbers that depend on who attacks whom (`simMatchups`).
 * Every number comes from the same functions the live rolls call, so the simulator and the table agree. Read-only:
 * nothing here writes a document.
 */
import { SIM_SIDES, blankSimActor } from '../../../utils/combat-sim/sim-shape.mjs';
import { notSimulatedFor, notSimulatedEntry } from '../../../utils/combat-sim/not-simulated.mjs';
import { isMobSide, isPlayerControlled } from '../../../utils/combat/combat-sides.mjs';
import { getCurrentFloor } from '../../../utils/floor/current-floor.mjs';
import { countedFloorOf } from '../../../utils/floor/mob-floor.mjs';
import { getHpPerBar } from '../../combat-metrics.mjs';
import { topSlotAddOf } from '../../../utils/damage/slot-math.mjs';
import { antiPiercingGearDr, targetDamageContexts } from '../../actor/damage-math.mjs';
import { zeroHealthOutcome, dyingRounds } from '../../actor/dying.mjs';
import { defaultActionMax } from '../action-ledger.mjs';
import { hasRuleFlag, RULE_FLAGS } from '../../../utils/tag/tag-behaviour.mjs';
import { getItemAllTags } from '../../active-tags.mjs';
import { getAttackDifficultyState, getEvadeTargetDC, incomingAdvantageOf, mobTargetDifficulty } from '../../actor/attack-targets.mjs';
import { attackToHitDisplay } from '../../../utils/attack/to-hit-display.mjs';
import { isOneHandedPenalty, isNaturalWeapon } from '../../../utils/gear/wielding.mjs';
import { toHitForTarget } from '../../../utils/attack/per-target-to-hit.mjs';
import { itemRangeBonus } from '../../../utils/attack/attack-range.mjs';
import { itemBaseReachFeet } from '../../../utils/attack/touch-reach.mjs';
import { heldReachFeet } from '../../../utils/attack/creature-reach.mjs';
import { collectNaturalRange } from '../../../utils/roll/natural-range.mjs';
import { prepareAttackDamage } from '../../actor/combat-damage.mjs';
import { prepareSpellDamage } from '../../actor/spell-damage-roll.mjs';
import { evadeRollPlan } from '../../actor/combat-targeting.mjs';
import { spellCostPlan, isGrantedSpellOf } from '../../actor/spell-cast.mjs';
import { healingPlan, healBonusSlots, isSingleTargetHeal } from '../../actor/use-card-parts.mjs';
import { healFormulaRange } from '../../../utils/damage/heal-formula.mjs';
import { emptyChoices } from '../../../utils/attack/attack-options.mjs';
import { buildRollContext, resolveDamageContext, serializeRollContext } from '../../../utils/roll/roll-context.mjs';
import { resolveApplyRows } from '../../../utils/damage/per-target-damage.mjs';
import { resolveReachedRankBreaks } from '../../../utils/skill/rank-breaks.mjs';
import { actingRank, castRankOf } from '../../../utils/skill/rank-source.mjs';
import { effectiveCooldown } from '../../../utils/time/cooldowns.mjs';
import { resolveAreaGeometry, areaReach } from '../../../utils/area/area-geometry.mjs';
import { offersSpellAttack } from '../../../utils/attack/spell-cast-link.mjs';
import { healthGateOf } from '../../../utils/attack/health-gate.mjs';
import { parseDiceSum } from '../../../utils/rng.mjs';
import { isPotion, isHealingItem } from '../../../utils/tag/tag-mechanics.mjs';
import { outcomeHealBars } from '../../../utils/loot/outcome-defaults.mjs';
import { workingGear } from '../../../utils/effects/gear-suppression.mjs';
import { RANGED_ANY } from '../../../data/tag-vocabulary.mjs';
import { hotRoundsOf } from '../../../utils/time/hot-rounds.mjs';
import { companionOf, activeAurasOf, heldAuraSourcesOf, itemRankOf, auraOptionsOf, buffOptionsOf } from './sim-companions.mjs';
import { onHitOf, conditionCatalogOf, conditionsInForce, tickRowOf, onHitTickRows, hasUnplayedRiders, interruptOptionsOf, unreadableTick } from './sim-conditions.mjs';

/** The stats a sim actor carries (`system.abilities`). */
const SIM_STATS = ['str', 'dex', 'con', 'int', 'cha'];
/** Rule flags the engine reads (8.5.6, 8.7). */
const ENGINE_FLAGS = [
  RULE_FLAGS.noActions, RULE_FLAGS.forfeitsAction, RULE_FLAGS.onlyAttackMove, RULE_FLAGS.noMove, RULE_FLAGS.noCast,
  RULE_FLAGS.noHealing, RULE_FLAGS.selfDirected, RULE_FLAGS.commandCheck, RULE_FLAGS.commandTogether, RULE_FLAGS.mount,
  RULE_FLAGS.noRedirect, RULE_FLAGS.antiPiercing, RULE_FLAGS.uncountedAlly, RULE_FLAGS.noEvadeFailExtras
];
/** A non-boss mob attacks once a round (`recordCombatantAction`'s cap, p. 81). */
const MOB_ATTACKS_PER_ROUND = 1;

const num = (v) => Number(v) || 0;
const tagsOf = (item) => (item?.allTags instanceof Set ? item.allTags : getItemAllTags(item));
const hasAnyTag = (tags, list) => list.some((t) => tags.has(t));

/** The parts a `parseDiceSum` cannot read, as formulas (F4 a: dropped from the option, listed). */
const unreadableDice = (parts) => parts.map((p) => String(p.dice ?? '').trim()).filter((d) => d && !parseDiceSum(d));

/** `{ flat, diceParts, advantage }` of a to-hit display. */
const toHitOf = (hit) => ({ flat: hit.total, diceParts: [...hit.diceParts], advantage: hit.advMode, advantageNet: hit.advNet, targetRows: structuredClone(hit.targetRows) });

/** Whether an attack ignores Damage Reduction: the item's own flag, its Skill's reached break, or worn gear that grants it. */
function ignoresDr(actor, item, skill) {
  if (item.system?.ignoreDR || item.system?.isArmorPiercing) return true;
  for (const source of [skill, item]) {
    if (source && resolveReachedRankBreaks(source, Math.max(actingRank(source), 1)).isArmorPiercing) return true;
  }
  return workingGear(actor, actor.items, 'attackExtras').some((g) => g.system?.ignoreDR || g.system?.isArmorPiercing);
}

/** The reach of an attack in feet, or null for a ranged weapon with no range set (the far band, listed `range-unset`). */
function reachOf(item) {
  const tags = tagsOf(item);
  const feet = itemBaseReachFeet(item) + itemRangeBonus(item);
  if (feet > 0) return { reachFeet: feet, rangeUnset: false };
  if (hasAnyTag(tags, RANGED_ANY)) return { reachFeet: null, rangeUnset: true };
  return { reachFeet: heldReachFeet(item, item.actor ?? null), rangeUnset: false };
}

/** The cooldown of an item in rounds; any other unit is listed `cooldown-unit` (once per fight). */
function cooldownOf(item, rank) {
  const cd = effectiveCooldown(item, { rank });
  if (!cd.unit) return {};
  return cd.unit === 'rounds' ? { cooldownRounds: cd.value } : { cooldownUnit: cd.unit };
}

/** What an attack's damage is before the dice: the live parts, the Critical Hit parts, the multipliers and the per-target rows. */
function damageOf(actor, item, skill) {
  const rollContext = resolveDamageContext(actor, {}, { item, skill, other: null });
  const choices = emptyChoices();
  const made = item.type === 'spell'
    ? prepareSpellDamage(actor, item, { rollContext, choices, options: {} })
    : prepareAttackDamage(actor, item, { rollContext, choices, options: {}, matchingSkill: skill });
  const parts = structuredClone(made.parts);
  return {
    damage: {
      parts: parts.filter((p) => !p.crit),
      critParts: parts.filter((p) => p.crit),
      multipliers: structuredClone(made.dmod.multipliers),
      targetRows: structuredClone(made.dmod.targetRows)
    }
  };
}

/** One attack option (a weapon, an attack item, an attack Skill or an attack spell). */
function attackOption(actor, item, { profile = null, floor, isMob }) {
  const isSpell = item.type === 'spell';
  const skill = profile?.matchingSkillId ? actor.items.get(profile.matchingSkillId) ?? null : null;
  const { damage } = damageOf(actor, item, skill);
  const rank = isSpell ? castRankOf(item) : (profile?.skillRank ?? 0);
  const option = {
    kind: 'attack', key: `attack:${item.id}`, itemId: item.id, actionType: isSpell ? 'cast' : 'attack',
    ...reachOf(item), area: resolveAreaGeometry(item) ? { feet: areaReach(resolveAreaGeometry(item)) } : null,
    damage, ignoreDR: ignoresDr(actor, item, skill), naturals: collectNaturalRange(actor, { item, skill }),
    unreadableDice: unreadableDice([...damage.parts, ...damage.critParts]), ...cooldownOf(item, rank)
  };
  // An attack marked usable only at a share of the Health Bar: the simulator holds it back until its bearer is there.
  if (healthGateOf(item) !== null) option.healthGatePercent = healthGateOf(item);
  if (isSpell) option.manaCost = spellCostPlan(actor, item, {}, { isGrantedSpell: isGrantedSpellOf(item) }).manaCost;
  const onHit = onHitOf(item, rank);
  if (onHit) option.onHit = onHit;
  if (hasUnplayedRiders(item, rank)) option.unplayedRiders = true;
  if (isMob) {
    const state = getAttackDifficultyState(actor, item, floor);
    option.mob = { base: state.base, floor: state.floor, net: state.net, flat: state.flat, dc: state.dc };
  } else {
    const sys = item.system ?? {};
    const hit = attackToHitDisplay(actor, isSpell
      ? { item, stat: String(sys.stat || 'int').toLowerCase(), rank, check: ['skill', 'attack', 'spell'], split: true }
      : {
        item, skill, stat: profile.toHitStat, rank: profile.skillRank, split: true, tags: [sys.slot].filter(Boolean),
        isOneHandedPenalty: isOneHandedPenalty(sys, { handless: isNaturalWeapon(item) })
      });
    option.toHit = toHitOf(hit);
  }
  return option;
}

/** A healing Spell, Skill or gear: the heal formula parsed, with the Stat Mods and bonus it is rolled with. */
function healOption(actor, item) {
  const isSpell = item.type === 'spell';
  const rank = itemRankOf(item);
  const resolvedBreaks = resolveReachedRankBreaks(item, rank);
  const plan = healingPlan(actor, item, { rank, resolvedBreaks });
  const targetFilter = String(item.system?.healing?.targetFilter ?? '');
  const singleTarget = isSingleTargetHeal(item, { targetFilter });
  const range = healFormulaRange(plan.parsed, { mods: plan.mods, rank, bonus: plan.bonus });
  return {
    kind: 'heal', key: `heal:${item.id}`, itemId: item.id, actionType: isSpell ? 'cast' : 'heal',
    heal: { parsed: structuredClone(plan.parsed), mods: plan.mods, rank, bonus: plan.bonus ?? 0, full: plan.parsed.full === true, mean: range?.mean ?? 0 },
    // A heal over time heals its rolled slots each round for `hotRounds` rounds instead of at once (only a readable, not full, heal)
    ...(item.system?.healing?.isHoT && plan.parsed.readable && !plan.parsed.full ? { hotRounds: hotRoundsOf(item.system.healing) } : {}),
    bonusSlots: healBonusSlots(actor, item, { singleTarget }), targetFilter, singleTarget, ...reachOf(item),
    ...(isSpell ? { manaCost: spellCostPlan(actor, item, {}, { isGrantedSpell: isGrantedSpellOf(item) }).manaCost } : {}),
    ...cooldownOf(item, rank)
  };
}

/** A healing potion the actor holds: the slots its heal outcome restores and how many are left. */
function potionOption(item) {
  const outcome = (item.system?.outcomes ?? []).find((o) => o?.type === 'heal');
  if (!outcome) return null;
  return { kind: 'potion', key: `potion:${item.id}`, itemId: item.id, actionType: 'item', bars: outcomeHealBars(outcome), quantity: num(item.system?.quantity) };
}

/** Every option the actor can choose, in the order the sheet lists them, and the buffs it holds that no option can play. */
function optionsOf(actor, { floor, isMob }) {
  const options = [];
  const items = Array.from(actor.items ?? []);
  for (const profile of actor.getSynthesizedAttacks?.() ?? []) options.push(attackOption(actor, profile.item, { profile, floor, isMob }));
  for (const spell of items.filter((i) => i.type === 'spell' && offersSpellAttack(i))) options.push(attackOption(actor, spell, { floor, isMob }));
  for (const item of items) {
    if (item.system?.healing?.hasHealing && ['spell', 'skill', 'gear'].includes(item.type)) options.push(healOption(actor, item));
    else if (item.type === 'loot' && isPotion(item) && isHealingItem(item)) {
      const potion = potionOption(item);
      if (potion) options.push(potion);
    }
  }
  options.push(...interruptOptionsOf(actor));
  options.push(...auraOptionsOf(actor, cooldownOf));
  const buffs = buffOptionsOf(actor, cooldownOf, (item) => reachOf(item).reachFeet);
  options.push(...buffs.options);
  options.push({ kind: 'move', key: 'move', actionType: 'move' }, { kind: 'evade', key: 'evade', actionType: 'evade' });
  return { options: options.filter((o) => o.kind !== 'attack' || o.damage), unreadBuffs: buffs.unread };
}

/**
 * The plain data of one actor for the simulator. Reads the sheet's current Health, Mana and cooldown state, or the maxima
 * with `fresh` (F3 a).
 * @param {object} actor a world actor, a token's actor or a compendium document
 * @param {object} [opts]
 * @param {boolean} [opts.fresh] start at full Health and Mana
 * @param {number} [opts.floor] the Floor the numbers are read at (the current Floor by default)
 * @param {string} [opts.id] the roster id (the actor's uuid by default)
 * @param {'party'|'mobs'} [opts.side] overrides the side `isMobSide` gives
 * @param {number} [opts.alliesCount] crawler-side combatants, for a boss's Action budget (2 when no Combat, as live)
 * @returns {import('../../../utils/combat-sim/sim-shape.mjs').SimActor}
 */
export function simSnapshot(actor, { fresh = false, floor, id, side, alliesCount = 2 } = {}) {
  // A mob's numbers are read at the Floor the mob counts (the AI Imbalance dial's bonus included); a crawler's at the Floor given.
  const atFloor = countedFloorOf(actor, floor ?? getCurrentFloor());
  const out = blankSimActor();
  const sys = actor.system ?? {};
  const isMob = actor.type === 'mob';
  const mobSide = isMobSide({ actor });
  const hp = sys.attributes?.hp ?? {};
  const mana = sys.attributes?.mana ?? {};
  const dr = sys.attributes?.dr ?? {};
  const tb = hp.tempBars ?? {};
  Object.assign(out, {
    id: id ?? actor.uuid ?? actor.id ?? '', sourceKey: actor.uuid ?? actor.id ?? '', type: actor.type, name: String(actor.name ?? ''),
    side: side ?? (mobSide ? SIM_SIDES.mobs : SIM_SIDES.party), floor: atFloor, level: num(sys.details?.level) || 1,
    isBoss: Boolean(actor.isBoss), bossTier: actor.bossTier && actor.bossTier !== 'none' ? actor.bossTier : null,
    countsAsAlly: !mobSide && !hasRuleFlag(actor, RULE_FLAGS.uncountedAlly),
    zeroHealth: zeroHealthOutcome(actor), dyingRounds: dyingRounds(actor), antiPiercingDr: antiPiercingGearDr(actor)
  });
  out.system.abilities = Object.fromEntries(SIM_STATS.map((k) => [k, { mod: num(sys.abilities?.[k]?.mod) }]));
  out.system.attributes = {
    hp: {
      value: fresh ? num(hp.max) : num(hp.value), max: num(hp.max), bars: num(hp.bars), hpPerBar: getHpPerBar(actor), temp: num(hp.temp),
      topSlotAdd: topSlotAddOf(actor),
      tempBars: { count: num(tb.count), hpPerSlot: num(tb.hpPerSlot), currentSlotHp: num(tb.currentSlotHp), element: String(tb.element ?? ''), passTag: String(tb.passTag ?? '') }
    },
    dr: { total: num(dr.total), unscaled: num(dr.unscaled ?? dr.total), scale: num(dr.scale) || 1 },
    mana: { value: fresh ? num(mana.max) : num(mana.value), max: num(mana.max) }
  };
  out.actions = {
    max: defaultActionMax({ actor, isMob: mobSide, isBoss: out.isBoss, isStepZero: false, alliesCount }),
    attackCap: isMob && !out.isBoss ? MOB_ATTACKS_PER_ROUND : null
  };
  const { options, unreadBuffs } = optionsOf(actor, { floor: atFloor, isMob });
  out.options = options;
  out.companions = companionOf(actor);
  out.auras = activeAurasOf(actor);
  out.heldAuras = heldAuraSourcesOf(actor);
  const evadePlan = evadeRollPlan(actor, buildRollContext({ actor, phase: 'check', check: 'evade', stat: 'dex', other: null }));
  out.evade = { flat: evadePlan.flat, diceParts: [...evadePlan.diceParts], advantage: evadePlan.advantage.mode, areaOutcome: evadePlan.areaOutcome };
  out.ruleFlags = ENGINE_FLAGS.filter((flag) => hasRuleFlag(actor, flag));
  const carried = conditionsInForce(actor);
  const catalog = conditionCatalogOf(out.options);
  out.conditions = carried.map((c) => c.condition);
  out.conditionCatalog = Object.fromEntries(Object.entries(catalog).map(([ref, c]) => [ref, c.condition]));
  out.tickRows = Object.fromEntries(carried.filter((c) => c.condition.tick).map((c) => [c.condition.id, tickRowOf(actor, c.def, reductionOf)]));
  out.notSimulated = [...notSimulatedFor(actor, out), ...unreadBuffs.map((u) => notSimulatedEntry('buff-rows', actor.items.get(u.itemId)?.name ?? '', u.detail))];
  for (const { condition, unread } of [...carried, ...Object.values(catalog)]) {
    if (unread) out.notSimulated.push(notSimulatedEntry('debuff-rows', condition.name, condition.id));
    const unreadable = unreadableTick(condition, out.system.attributes.hp.hpPerBar);
    if (unreadable) out.notSimulated.push(notSimulatedEntry('dice-formula', condition.name, unreadable));
  }
  return out;
}

/** The fields of a `getDamageReduction` answer the engine reads. */
const reductionOf = (red) => ({
  percent: num(red.percent), flat: num(red.flat), flatAll: num(red.flatAll), dr: num(red.dr), rounding: red.rounding ?? 'up', isResistant: Boolean(red.isResistant),
  isImmune: Boolean(red.isImmune), vulnerable: Boolean(red.vulnerable), vulnerableBy: num(red.vulnerableBy) || 1, suppressDr: Boolean(red.suppressDr),
  hbFactor: num(red.hbFactor) || 1, drFactor: num(red.drFactor) || 1, hbAdd: num(red.hbAdd), extra: num(red.extra)
});

/** The matchup of one option of `attacker` against `target`. */
function matchupOf(attacker, option, target, floor) {
  const item = attacker.items.get(option.itemId);
  const skill = item?.type === 'spell' ? null : (attacker.getSynthesizedAttacks().find((p) => p.item === item)?.matchingSkillId ?? null);
  const skillItem = skill ? attacker.items.get(skill) : null;
  const toHitContext = buildRollContext({
    actor: attacker, phase: 'toHit', item, skill: skillItem, check: item.type === 'spell' ? ['skill', 'attack', 'spell'] : ['skill', 'attack'], other: null
  });
  const damageContext = resolveDamageContext(attacker, {}, { item, skill: skillItem, other: null });
  const incoming = incomingAdvantageOf(attacker, target, toHitContext);
  const evadeContext = (other) => buildRollContext({ actor: target, phase: 'check', check: 'evade', stat: 'dex', other, otherRole: 'attacker' });
  const out = {
    dc: 0, disadvantaged: false, toHitBonus: 0, advantage: incoming.advantages.length - incoming.disadvantages.length,
    evadeFlat: evadeRollPlan(target, evadeContext(attacker)).flat - evadeRollPlan(target, evadeContext(null)).flat,
    reductions: {}, targetRows: [], tags: [], critTags: [], attackTags: [], npcVsNpc: null,
    // What a round-end tick of each debuff this attack lands meets on the target, judged with the debuff as the item (p. 96)
    conditionRows: onHitTickRows(target, option, reductionOf)
  };
  if (option.mob) {
    const difficulty = mobTargetDifficulty(option.mob, target, attacker, toHitContext);
    out.dc = difficulty.dc;
    out.disadvantaged = difficulty.disadvantaged;
    out.net = difficulty.net;
    // The Floor this mob's Evade Major Fail adds, only when the dial moved it off the fight's Floor
    const counted = countedFloorOf(attacker, floor);
    if (counted !== floor) out.attackFloor = counted;
    if (!isPlayerControlled(target) && target.type !== 'mount_vehicle') {
      out.npcVsNpc = { attack: difficulty.dc, evade: getEvadeTargetDC(target, floor, { attacker }) };
    }
  } else {
    out.dc = getEvadeTargetDC(target, floor, { attacker });
    out.toHitBonus = toHitForTarget(option.toHit.targetRows, toHitContext, target).bonus;
  }
  const contextsFor = (isCrit) => targetDamageContexts({
    targetActor: target, attackerActor: attacker, rollContext: serializeRollContext(damageContext), isCrit, amazingOn: false,
    targetRows: option.damage.targetRows, clickTargets: null, parts: []
  });
  const contexts = contextsFor(false);
  out.targetRows = structuredClone(resolveApplyRows(option.damage.targetRows, { subject: target, targets: [target], context: contexts.retargeted }));
  // The tags the per-target rows are judged by at the hit (a Critical Hit adds its own) and the tags a shield's pass-by reads
  out.tags = [...(contexts.retargeted?.tags ?? [])];
  out.critTags = [...(contextsFor(true).retargeted?.tags ?? [])];
  out.attackTags = [...contexts.attackTags];
  const types = new Set([...option.damage.parts, ...option.damage.critParts].map((p) => String(p.type || 'Physical')));
  for (const type of types) out.reductions[type] = reductionOf(target.getDamageReduction(type, contexts.defenseContext));
  return out;
}

/**
 * The attacker-and-target numbers the engine cannot read from either actor alone (F2 a): the Difficulty the target's Evade
 * must meet, the target's to-hit rows, the Advantage and Evade rows the attacker's tags trigger, the reductions per damage
 * type and the per-target damage rows, read once with the live functions. Copies of one actor share a row (`sourceKey`).
 * @param {import('../../../utils/combat-sim/sim-shape.mjs').SimActor[]} simActors
 * @param {object[]} liveActors the actors the snapshots came from
 * @param {{ floor?: number }} [opts]
 * @returns {Record<string, Record<string, Record<string, object>>>} `[attackerKey][optionKey][targetKey]`
 */
export function simMatchups(simActors, liveActors, { floor } = {}) {
  const atFloor = floor ?? getCurrentFloor();
  const byKey = new Map(liveActors.map((a) => [a.uuid ?? a.id, a]));
  const seen = new Map();
  for (const sim of simActors) if (!seen.has(sim.sourceKey)) seen.set(sim.sourceKey, sim);
  const table = {};
  for (const [attackerKey, sim] of seen) {
    const attacker = byKey.get(attackerKey);
    if (!attacker) continue;
    for (const option of sim.options.filter((o) => o.kind === 'attack')) {
      for (const targetKey of seen.keys()) {
        const target = byKey.get(targetKey);
        if (!target || targetKey === attackerKey) continue;
        ((table[attackerKey] ??= {})[option.key] ??= {})[targetKey] = matchupOf(attacker, option, target, atFloor);
      }
    }
    // An aura's pulse damage meets each enemy's reductions of its damage type (the live pulse applies through `applyDamage`)
    for (const aura of [...sim.auras, ...sim.options.filter((o) => o.kind === 'aura').map((o) => o.aura)].filter((x) => x.damage)) {
      for (const targetKey of seen.keys()) {
        const target = byKey.get(targetKey);
        if (!target || targetKey === attackerKey) continue;
        const type = String(aura.damage.type || 'Physical');
        ((table[attackerKey] ??= {})[aura.key] ??= {})[targetKey] = {
          dc: 0, disadvantaged: false, toHitBonus: 0, advantage: 0, evadeFlat: 0, reductions: { [type]: reductionOf(target.getDamageReduction(type, buildRollContext({ actor: target, phase: 'defense', tags: [], other: null, otherRole: 'attacker' }))) },
          targetRows: [], tags: [], critTags: [], attackTags: [], npcVsNpc: null
        };
      }
    }
  }
  return table;
}
