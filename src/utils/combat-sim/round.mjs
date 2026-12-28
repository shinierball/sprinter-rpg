/**
 * The round engine (8.5): plays the five steps of the round (p. 80) on plain `SimActor` data and the matchup table, with
 * injected dice and injected policies. It owns sequencing and the choice's legality; every number comes from a function the
 * live engine also calls (`evaluateRollOutcome`, `classifyEvade`, `hitFactors` and the rest of the damage maths, `npcTableBand`,
 * `rollHealSlots`). It never reads a document or the live flag, and never mutates its input.
 */
import { d20, d20ModeOf, rollParts } from './dice.mjs';
import { bandOf, reaches, canPass, areaVictims } from './bands.mjs';
import { resolveHit } from './hit.mjs';
import { isStanding, settleHit, applyHeal, actionFlags, flatCheckOf, flatOf, FLAT_KEYS, tickConditions, countDown, downed } from './conditions.mjs';
import { companionCauses, actingOrder, guideDifficulty, commandDifficulty, settleGuide, settleCommandCheck, START_GUIDANCE } from './companions.mjs';
import { auraMembers, grantAuraTempBars, rollAuraDamage } from './auras.mjs';
import { SIM_SIDES, isMeleeOption } from './sim-shape.mjs';
import { parseDiceSum, rollDiceSum } from '../rng.mjs';
import { langText } from '../lang-text.mjs';
import { evaluateRollOutcome, attackHits, isCriticalHitFace, isCriticalFailFace, COG_ROLL_OUTCOMES } from '../../documents/session/roll-outcomes.mjs';
import { classifyEvade } from '../roll/check-assists.mjs';
import { evadeFailDegree, meetsEvadeGate } from '../attack/evade-degrees.mjs';
import { npcComparison, npcTableBand } from '../combat/npc-vs-npc.mjs';
import { rollHealSlots } from '../damage/heal-formula.mjs';
import { opposedDifficulty } from '../../data/rules/difficulty-rules.mjs';
import { potionSicknessDue } from '../../data/rules/potion-rules.mjs';
import { bossActionBudget } from '../../data/mob-creation-rules.mjs';
import { defaultActionMax } from '../../documents/combat/action-ledger.mjs';
import { RULE_FLAGS } from '../tag/tag-behaviour.mjs';
import { MOB_ADVANTAGE_SHIFT } from '../../documents/actor/attack-targets.mjs';
import { riderImmunity, filterImmuneRiders } from '../damage/rider-immunity.mjs';
import { healthGateHolds } from '../attack/health-gate.mjs';

/** A fight nobody has won after this many rounds ends as `winner: 'none'` (a stalemate; this system's cap). */
const MAX_ROUNDS = 30;
/** The combat id the potion-sickness rule is judged against: a simulated fight has one. */
const SIM_COMBAT_ID = 'sim';
/** The d12 of Table 8 (p. 83). */
const NPC_TABLE_SIDES = 12;
/** The option kinds the engine reads. */
const KIND = Object.freeze({
  attack: 'attack', heal: 'heal', potion: 'potion', evade: 'evade', taunt: 'taunt', catcher: 'catcher', intervene: 'intervene',
  guide: 'guide', command: 'command', aura: 'aura', buff: 'buff'
});
const STEP = Object.freeze({ surprise: 0, declaration: 1, interrupts: 2, resolution: 3, actions: 4, cleanUp: 5 });
const SIDES = SIM_SIDES;
const ENEMY = Object.freeze({ party: SIDES.mobs, mobs: SIDES.party });
/** Toward the enemy: the party's zones rise to the clash and beyond, the mobs' fall. */
const TOWARD = Object.freeze({ party: 1, mobs: -1 });
/** Extra questions a mob's policy may be asked past its Actions, so an over-cap attack it keeps asking for cannot hang the engine. */
const MAX_DECLARATIONS = 4;
/** A generous cap on passes of step 4, so a policy that never says "done" cannot hang the engine. */
const MAX_PASSES = 100;

const TEXT = Object.freeze({
  'COG.CombatSim.Log.Surprise': 'Surprise: the party acts first.',
  'COG.CombatSim.Log.Hit': '{actor} hits {target}: {slots} slot(s) lost.',
  'COG.CombatSim.Log.Miss': '{actor} misses {target}.',
  'COG.CombatSim.Log.NearMiss': '{actor} narrowly misses {target}.',
  'COG.CombatSim.Log.Fumble': '{actor} fumbles the attack (not played out).',
  'COG.CombatSim.Log.Evaded': '{target} evades {actor}.',
  'COG.CombatSim.Log.EvadeFailed': '{target} fails to evade {actor}.',
  'COG.CombatSim.Log.Intervene': '{actor} intervenes for {target}.',
  'COG.CombatSim.Log.Heal': '{actor} heals {target} for {slots} slot(s).',
  'COG.CombatSim.Log.Condition': '{target} is afflicted: {condition}.',
  'COG.CombatSim.Log.HotStart': '{actor} sets a heal over time on {target}: {slots} slot(s) a round for {rounds} round(s).',
  'COG.CombatSim.Log.HotTick': '{target} is healed {slots} slot(s) over time.',
  'COG.CombatSim.Log.Potion': '{actor} drinks a potion: {slots} slot(s).',
  'COG.CombatSim.Log.Move': '{actor} moves.',
  'COG.CombatSim.Log.Taunt': '{actor} taunts {target}.',
  'COG.CombatSim.Log.Catcher': '{actor} guards {target}.',
  'COG.CombatSim.Log.Dying': '{target} is Dying.',
  'COG.CombatSim.Log.Died': '{target} dies.',
  'COG.CombatSim.Log.Tick': '{target} takes {damage} from a condition.',
  'COG.CombatSim.Log.TickAvoided': '{target} shrugs off a condition that would have dropped them.',
  'COG.CombatSim.Log.Wasted': '{actor}\'s attack finds no target.',
  'COG.CombatSim.Log.OverCap': '{actor} has no attack left this round.',
  'COG.CombatSim.Log.TableEight': '{actor} against {target} on the NPC table: {band}.',
  'COG.CombatSim.Log.Guide': '{actor} guides {target}: {state}.',
  'COG.CombatSim.Log.Command': '{actor} commands {target}.',
  'COG.CombatSim.Log.AuraCast': '{actor} raises an aura.',
  'COG.CombatSim.Log.AuraHeal': '{actor}\'s aura heals {target} for {slots} slot(s).',
  'COG.CombatSim.Log.AuraDamage': '{actor}\'s aura hurts {target}: {slots} slot(s) lost.',
  'COG.CombatSim.Log.BuffCast': '{actor} gives {target} {buff}.'
});
const logText = langText(TEXT);

const stepsOf = (mode) => (mode === 'advantage' ? 1 : mode === 'disadvantage' ? -1 : 0);
const num = (v) => Number(v) || 0;

/** A blank per-combatant statistics record. */
const blankStats = () => ({
  slotsLost: 0, slotsHealed: 0, damageDealt: 0, healingDone: 0, wentDying: false, died: false, manaSpent: 0, potionsUsed: 0, healingCastsUsed: 0,
  injuries: { minor: 0, major: 0 }, actionsUsed: 0, ruleBreaks: 0
});

/** A matchup row with nothing in it, for a pair the table has no row for. */
const emptyMatchup = (option) => ({
  dc: option?.mob?.dc ?? 0, net: option?.mob?.net, disadvantaged: false, toHitBonus: 0, advantage: 0, evadeFlat: 0, reductions: {}, targetRows: [],
  tags: [], critTags: [], attackTags: [], npcVsNpc: null
});

/**
 * @typedef {object} SimFight
 * @property {import('./sim-shape.mjs').SimActor[]} actors
 * @property {Record<string, Record<string, Record<string, object>>>} [matchups] `[attackerKey][optionKey][targetKey]`
 * @property {Record<string, number>} zones starting zone by actor id (`ZONE`)
 * @property {number} floor
 * @property {'none'|'party'} [surprise] `'party'` plays a Surprise step (Step 0, p. 80) before round 1; mobs never act in it, so there is no mob Step 0
 * @property {number} [maxRounds]
 */

/**
 * Play one fight.
 * @param {SimFight} fight
 * @param {{ party: object, mobs: object }} policies `party.interrupts(view, actor)`, `party.act(view, actor)`,
 *   optional `party.intervene(view, actor, check)`; `mobs.declare(view, actor)` (one Action, asked again until it is out of Actions or answers null). An Action is
 *   `{ kind, optionKey?, targetId?, toward? }`; `party.interrupts` returns a list. In Step 4 `party.nextActor(view, ready)` (optional) names which ready crawler
 *   acts next and `party.act` is asked for it; without `nextActor` the crawlers play round-robin, each pass in the order it began with.
 * @param {{ die: (sides: number) => number }} rng
 * @param {{ keepLog?: boolean }} [options]
 * @returns {{ winner: 'party'|'mobs'|'none', rounds: number, perActor: Record<string, object>, consumablesUsed: number, healingCastsUsed: number, healsUsed: number, log: object[] }}
 *   the three counts are the party side's whole fight (potions spent, heal Actions and healing auras raised, and their sum); they are information, healing does not decide Weak
 */
export function simulateFight(fight, policies, rng, { keepLog = false } = {}) {
  const actors = new Map(structuredClone(fight.actors).map((a) => [a.id, a]));
  const order = fight.actors.map((a) => a.id);
  const zones = { ...fight.zones };
  const floor = Number(fight.floor) || 0;
  const rt = new Map();
  const stats = {};
  const log = [];
  const state = { round: 0, step: STEP.declaration, declared: [], maxAlliesSeen: 0 };
  for (const [id, actor] of actors) {
    rt.set(id, {
      dying: null, dead: false, actionsLeft: 0, attacksMade: 0, evading: false, cooldowns: {}, used: new Set(), lastPotion: null,
      quantity: Object.fromEntries(actor.options.filter((o) => o.kind === KIND.potion).map((o) => [o.key, num(o.quantity)])),
      tauntedBy: null, catchers: [], hots: [], exposedRound: -1, advantageOn: new Set(), done: false, guidance: START_GUIDANCE, commanded: false
    });
    stats[id] = blankStats();
    const hp = actor.system.attributes.hp;
    if (hp.max > 0 && hp.value <= 0) {
      downed(actor, rt.get(id));
      // A combatant already Dying at the snapshot has gone Dying: no run of this fight is clean (10.70c6 N2)
      stats[id].wentDying = rt.get(id).dying !== null;
    }
  }

  const side = (id) => actors.get(id).side;
  const standingIds = (s) => order.filter((id) => (s === undefined || side(id) === s) && isStanding(rt.get(id)));
  const livingIds = () => order.filter((id) => !rt.get(id).dead);
  const record = (entry) => {
    if (keepLog) log.push({ round: state.round, step: state.step, actorId: null, action: '', targetId: null, d20: null, total: null, dc: null, outcome: '', damage: 0, slots: 0, note: '', ...entry });
  };
  const nameOf = (id) => actors.get(id)?.name ?? '';
  const winner = () => {
    const party = standingIds(SIDES.party).length;
    const mobs = standingIds(SIDES.mobs).length;
    if (party && mobs) return null;
    if (!party && !mobs) return 'none';
    return party ? SIDES.party : SIDES.mobs;
  };
  const countAllies = () => order.filter((id) => side(id) === SIDES.party && actors.get(id).countsAsAlly).length;
  const flagsOf = (id) => actionFlags(actors.get(id), rt.get(id));
  const zoneOf = (id) => zones[id];

  // -- pets and minions (8.7.1, 8.7.2) -------------------------------------------------------------------------------------

  /** Each pet's or minion's owner or controller: the combatant sharing its `controllerKey` (on its side when there are several). */
  const controllers = new Map();
  for (const actor of actors.values()) {
    if (!actor.companions) continue;
    const found = [...actors.values()].filter((o) => o.id !== actor.id && o.sourceKey === actor.companions.controllerKey);
    controllers.set(actor.id, (found.find((o) => o.side === actor.side) ?? found[0])?.id ?? null);
  }
  const controllerIdOf = (id) => controllers.get(id) ?? null;
  const controllerDead = (id) => {
    const boss = controllerIdOf(id);
    return boss !== null && rt.get(boss).dead;
  };
  /** Whether the guidance rule (a pet) or the order rule (a minion) keeps the combatant from an Action of this type now. */
  const heldBack = (actor, actionType) => {
    if (!actor.companions) return false;
    const r = rt.get(actor.id);
    return companionCauses(actor, { guidance: r.guidance, commanded: r.commanded, controllerDead: controllerDead(actor.id), attacked: r.attacksMade >= 1 }, actionType).length > 0;
  };
  /** The minions of a `command` option that an order would still reach: alive, not self-directed, not Bereft, not yet commanded. */
  const orderable = (option) => option.minionIds.filter((id) => {
    const minion = actors.get(id);
    return minion && !rt.get(id).dead && !rt.get(id).commanded && !minion.companions.selfDirected && !minion.companions.bereft && !controllerDead(id);
  });
  /** The combatants in the order they act: each pet or minion right after its owner or controller. */
  const inActingOrder = (ids) => actingOrder(ids, controllerIdOf);

  // -- auras (8.7.3) -------------------------------------------------------------------------------------------------------

  /** The auras in force: those active at the snapshot (their holder already has the entry effects), then those cast. */
  const auras = [];
  const NO_FLAT = Object.freeze(Object.fromEntries(FLAT_KEYS.map((k) => [k, 0])));
  for (const actor of actors.values()) {
    for (const aura of actor.auras ?? []) auras.push({ holderId: actor.id, aura, roundsLeft: aura.roundsLeft, granted: new Set([actor.id]), hotted: new Set([actor.id]), onAtStart: true });
  }
  const auraActive = (holderId, key) => auras.some((a) => a.holderId === holderId && a.aura.key === key);
  const auraRunning = (entry) => !rt.get(entry.holderId).dead;
  const membersOfAura = (entry) => auraMembers({ holder: actors.get(entry.holderId), aura: entry.aura, actors: livingIds().map((id) => actors.get(id)), zoneOf });
  /** Everything flat a combatant carries now: its conditions' `flat` records plus what the auras it stands in give (attack, damage, Evade). */
  const flatBonuses = (id) => {
    const holder = actors.get(id);
    // Nothing carried and no aura in force (most fights): the shared zero record, which callers only read
    if (!auras.length && !holder.conditions.length) return NO_FLAT;
    const out = {};
    for (const k of FLAT_KEYS) out[k] = flatOf(holder, k);
    for (const entry of auras) {
      if (!auraRunning(entry)) continue;
      // The holder gains its own aura's bonuses as its allies do (live `enterAuraCaster`); an aura already on at the snapshot has given its buff to whoever holds it, and the snapshot has read that buff's rows already
      if (entry.onAtStart && holder.heldAuras?.includes(entry.aura.sourceUuid)) continue;
      if (id !== entry.holderId && !membersOfAura(entry).allies.includes(id)) continue;
      const { bonuses } = entry.aura;
      out.toHit += num(bonuses.attack);
      out.damage += num(bonuses.damage);
      out.evade += num(bonuses.evade);
    }
    return out;
  };

  /** Actions for the round: Step 0 by `defaultActionMax`, a boss by its budget, else the snapshot's figure. */
  const roundActions = (actor, step0) => {
    if (step0) return defaultActionMax({ actor: null, isMob: actor.side === SIDES.mobs, isBoss: false, isStepZero: true, alliesCount: 0 });
    return actor.isBoss ? bossActionBudget(state.maxAlliesSeen) : actor.actions.max;
  };

  const optionOf = (actor, key) => actor.options.find((o) => o.key === key) ?? null;

  /**
   * Whether the actor could use an option now: Action flags, Mana, cooldown, potions in hand.
   * @param {{ mana?: number, keys?: Set<string> }} [pending] what earlier Actions of one planned list will already have paid (Mana, and options put on cooldown or used up), so a policy can ask about the Nth Action of a list before the first is taken
   */
  const usable = (actor, option, pending = {}) => {
    const r = rt.get(actor.id);
    const flags = flagsOf(actor.id);
    if (flags.has(RULE_FLAGS.noActions)) return false;
    if (option.actionType === 'cast' && flags.has(RULE_FLAGS.noCast)) return false;
    if ((option.kind === KIND.heal || option.kind === KIND.potion) && flags.has(RULE_FLAGS.noHealing)) return false;
    if (flags.has(RULE_FLAGS.onlyAttackMove) && ![KIND.attack, 'move'].includes(option.kind)) return false;
    if (option.kind === 'move' && flags.has(RULE_FLAGS.noMove)) return false;
    if (heldBack(actor, option.actionType)) return false;
    if (option.kind === KIND.guide && !(rt.has(option.companionId) && isStanding(rt.get(option.companionId)) && rt.get(option.companionId).guidance === START_GUIDANCE)) return false;
    if (option.kind === KIND.command && orderable(option).length === 0) return false;
    if (option.kind === KIND.aura && auraActive(actor.id, option.aura.key)) return false;
    if (option.healthGatePercent != null && !healthGateHolds(actor.system.attributes.hp, option.healthGatePercent)) return false;
    if (num(option.manaCost) > actor.system.attributes.mana.value - num(pending.mana)) return false;
    if (r.cooldowns[option.key] > 0 || r.used.has(option.key) || pending.keys?.has(option.key)) return false;
    if (option.kind === KIND.potion && (!(r.quantity[option.key] > 0) || potionSicknessDue({ last: r.lastPotion, combatId: SIM_COMBAT_ID, round: state.round }))) return false;
    return true;
  };

  const matchupOf = (attacker, option, target) => fight.matchups?.[attacker.sourceKey]?.[option.key]?.[target.sourceKey] ?? emptyMatchup(option);
  const reachable = (attacker, option, target) => reaches(option.reachFeet, zoneOf(attacker.id), zoneOf(target.id));

  const declaredAt = (id) => state.declared.filter((d) => d.targetId === id);
  const view = {
    get round() { return state.round; },
    floor,
    cacheHolder: fight,
    actor: (id) => actors.get(id),
    runtime: (id) => rt.get(id),
    zoneOf,
    standing: standingIds,
    enemiesOf: (actor) => livingIds().filter((id) => side(id) === ENEMY[actor.side]),
    alliesOf: (actor) => livingIds().filter((id) => side(id) === actor.side),
    actionsLeft: (id) => rt.get(id).actionsLeft,
    attacksLeft: (id) => (actors.get(id).actions.attackCap === null ? Infinity : Math.max(0, actors.get(id).actions.attackCap - rt.get(id).attacksMade)),
    declaredAt,
    flat: flatBonuses,
    controllerOf: controllerIdOf,
    orderable,
    auraMembers: (holderId, aura) => membersOfAura({ holderId, aura }),
    usable,
    reaches: (attacker, option, target) => reachable(attacker, option, target),
    matchup: matchupOf,
    options: (actor, kind) => actor.options.filter((o) => (!kind || o.kind === kind) && usable(actor, o))
  };

  // -- bookkeeping ---------------------------------------------------------------------------------------------------

  const spend = (id) => {
    const r = rt.get(id);
    if (r.actionsLeft < 1) throw new Error(`Combat simulator: ${id} has no Action left`);
    r.actionsLeft -= 1;
    stats[id].actionsUsed += 1;
  };

  const payFor = (actor, option) => {
    const r = rt.get(actor.id);
    if (option.manaCost) {
      actor.system.attributes.mana.value -= option.manaCost;
      stats[actor.id].manaSpent += option.manaCost;
    }
    if (option.cooldownRounds) r.cooldowns[option.key] = option.cooldownRounds;
    else if (option.cooldownUnit) r.used.add(option.key);
  };

  const noteDowned = (id, st) => {
    if (st.downed) {
      stats[id].wentDying = true;
      record({ actorId: id, targetId: id, action: 'dying', note: logText('COG.CombatSim.Log.Dying', { target: nameOf(id) }) });
    }
    if (st.died) {
      stats[id].died = true;
      record({ actorId: id, targetId: id, action: 'died', note: logText('COG.CombatSim.Log.Died', { target: nameOf(id) }) });
    }
  };

  /** A d20 check's total and degree: the face plus the flat figure and the rolled dice parts. */
  const rolledSum = (parts) => parts.reduce((sum, text) => sum + rollDiceSum(rng, parseDiceSum(text) ?? { terms: [] }), 0);

  // -- one hit lands -------------------------------------------------------------------------------------------------

  /**
   * A damage roll lands on one victim: the victim's Evade (a crawler-side victim that spent the Evade Action, or the free one
   * a Disadvantaged mob attack grants), a Catcher's interception, the hit pipeline, Dying and death.
   */
  const land = ({ attacker, option, victimId, parts, isCrit = false, amazing = null, isArea = false, catchable = true, engagedRanged = false }) => {
    let victim = actors.get(victimId);
    let matchup = matchupOf(attacker, option, victim);
    // A ranged or spell attack made while engaged (p. 84) takes one more Disadvantage: the row's net Advantage falls by 1, and the
    // Difficulty moves by the live shift of each net step (`mobTargetDifficulty`). Disadvantaged, the target gets a free Evade (p. 96).
    if (engagedRanged) {
      const was = Number.isFinite(matchup.net) ? matchup.net : (matchup.disadvantaged ? -1 : 0);
      const net = was - 1;
      matchup = { ...matchup, net, dc: matchup.dc + (Math.sign(net) - Math.sign(was)) * MOB_ADVANTAGE_SHIFT, disadvantaged: net < 0 };
    }
    const vr = rt.get(victimId);
    let evade = null;
    let evaded = false;
    let evadeSucceeded = false;
    let injury = null;
    const free = attacker.side === SIDES.mobs && matchup.disadvantaged;
    const mayEvade = victim.side === SIDES.party && !flagsOf(victimId).has(RULE_FLAGS.noActions) && !heldBack(victim, 'evade') && (vr.evading || free);
    if (mayEvade) {
      const evadeWaived = flagsOf(victimId).has(RULE_FLAGS.noEvadeFailExtras);
      const check = () => {
        const face = d20(rng, victim.evade.advantage);
        const total = face + victim.evade.flat + matchup.evadeFlat + rolledSum(victim.evade.diceParts) + flatCheckOf(victim) + flatBonuses(victimId).evade;
        const result = classifyEvade({ total, dc: matchup.dc, d20: face, isArea, areaOutcome: victim.evade.areaOutcome ?? 'half', floor: matchup.attackFloor ?? floor, waiveExtras: evadeWaived });
        record({ actorId: attacker.id, targetId: victimId, action: 'evade', d20: face, total, dc: matchup.dc, outcome: result.evadeOutcome, note: logText(result.isEvaded ? 'COG.CombatSim.Log.Evaded' : 'COG.CombatSim.Log.EvadeFailed', { actor: attacker.name, target: victim.name }) });
        lastTotal = total;
        return result;
      };
      let lastTotal = null;
      let result = check();
      // p. 96: a failed free Evade may be retried with the Evade Action; the second check decides, and its aftermath counts once
      if (!result.isEvaded && free && vr.evading) result = check();
      evade = { multiplier: result.damageMultiplier, floorBonus: result.floorBonus, double: result.double, naturalOne: result.naturalOne, outcome: result.evadeOutcome, total: lastTotal, dc: matchup.dc };
      evaded = result.damageMultiplier === 0;
      evadeSucceeded = result.isEvaded;
      injury = result.aftermath.injury ?? null;
      if (result.aftermath.advantage) vr.advantageOn.add(attacker.id);
    }
    if (evaded) {
      if (injury) stats[victimId].injuries[injury] += 1;
      return;
    }
    let extraDr = 0;
    let ignoreRiders = false;
    // Question 5135 c: only a hit that got through is caught; a half-evaded area hit did not (the ally's successful Evade stands)
    if (catchable && !evadeSucceeded) {
      const at = vr.catchers.findIndex((c) => isStanding(rt.get(c.id)) && (c.option.isFree || rt.get(c.id).actionsLeft >= 1) && usable(actors.get(c.id), c.option) && !(isArea && c.option.notVsArea) && reaches(c.option.range?.feet, zoneOf(c.id), zoneOf(victimId)));
      if (at >= 0) {
        // One Catcher Action takes one hit (p. 82; the entry p. 187): it is spent when it catches
        const [entry] = vr.catchers.splice(at, 1);
        const catcher = { ...entry, actor: actors.get(entry.id) };
        extraDr = num(catcher.option.drBonus);
        ignoreRiders = catcher.option.ignoreDebuffs === true;
        if (!catcher.option.isFree) spend(catcher.id);
        payFor(catcher.actor, catcher.option);
        victim = catcher.actor;
        // Question 5135 c: the caught hit lands nothing on the ally, so the injury its failed Evade would have counted is not counted
        injury = null;
        evade = null;
        record({ actorId: catcher.id, targetId: victimId, action: KIND.catcher, note: logText('COG.CombatSim.Log.Catcher', { actor: catcher.actor.name, target: nameOf(victimId) }) });
      }
    }
    if (injury) stats[victimId].injuries[injury] += 1;
    const hitMatchup = victim.id === victimId ? matchup : matchupOf(attacker, option, victim);
    const wasDying = rt.get(victim.id).dying !== null;
    const hit = resolveHit({
      target: victim, matchup: hitMatchup, parts, isCrit, ignoreDR: Boolean(option.ignoreDR), evade, amazing, extraDr: extraDr + flatBonuses(victim.id).dr
    });
    stats[victim.id].slotsLost += hit.slotsLost;
    stats[attacker.id].damageDealt += hit.actualDamage;
    record({ actorId: attacker.id, targetId: victim.id, action: 'hit', damage: hit.actualDamage, slots: hit.slotsLost, note: logText('COG.CombatSim.Log.Hit', { actor: attacker.name, target: victim.name, slots: hit.slotsLost }) });
    noteDowned(victim.id, settleHit(victim, rt.get(victim.id), hit, wasDying));
    landConditions(attacker, option, victim, { hit, evade, isCrit, ignoreRiders, matchup: hitMatchup });
  };

  /**
   * The debuffs a hit lands (the live `applyDamageToTarget` riders): the option's any-hit list, its Evade-fail list at the
   * degree of the victim's Evade, its slot-loss list at the slots this hit cost, and a Critical Hit's list. A second landing
   * of one debuff renews its timer. A full Evade never reaches here. As the live applier: a Catcher's Rank 15 `ignoreDebuffs`
   * lands none, and a target immune to the hit's damage (or to the debuff's own type) takes the riders that damage brings no more (core p. 93).
   */
  const landConditions = (attacker, option, victim, { hit, evade, isCrit, ignoreRiders, matchup }) => {
    const riders = option.onHit;
    if (!riders || ignoreRiders || rt.get(victim.id).dead) return;
    const degree = evadeFailDegree(evade ? { outcome: evade.outcome, naturalOne: evade.naturalOne, total: evade.total, dc: evade.dc } : null);
    const refs = [
      ...riders.debuffs,
      ...riders.evadeFail.filter((e) => meetsEvadeGate(degree, e.degree)).map((e) => e.ref),
      ...riders.slotLoss.filter((e) => hit.slotsLost >= e.minSlotsLost).map((e) => e.ref),
      ...(isCrit ? riders.crit : [])
    ];
    const typeOf = (ref) => attacker.conditionCatalog?.[ref]?.damageType ?? '';
    const { kept } = filterImmuneRiders([...new Set(refs)], riderImmunity(hit), typeOf);
    for (const ref of kept) {
      const condition = attacker.conditionCatalog?.[ref];
      if (!condition) continue;
      victim.conditions = [...victim.conditions.filter((c) => c.id !== condition.id), structuredClone(condition)];
      if (matchup?.conditionRows?.[ref]) victim.tickRows = { ...victim.tickRows, [condition.id]: matchup.conditionRows[ref] };
      record({ actorId: attacker.id, targetId: victim.id, action: 'condition', note: logText('COG.CombatSim.Log.Condition', { target: victim.name, condition: condition.name || condition.id }) });
    }
  };

  /** The creatures one damage roll lands on: the target alone, or the area's victims. */
  const victimsOf = (attacker, option, targetId) => {
    if (!option.area) return [targetId];
    const standing = livingIds().map((id) => ({ id, zone: zoneOf(id) }));
    return areaVictims({ target: targetId, attacker: attacker.id, size: option.area.feet, standing, rng });
  };

  /** Roll an option's damage (with its Critical Hit dice) and land it on its victims. */
  const strike = (attacker, option, targetId, { isCrit = false, amazing = null, bonusDamage = 0, engagedRanged = false } = {}) => {
    const parts = rollParts(rng, [...option.damage.parts, ...(isCrit ? option.damage.critParts : [])], option.damage.multipliers);
    const extra = bonusDamage + flatBonuses(attacker.id).damage;
    if (extra > 0) parts.push({ type: parts[0]?.type ?? 'Physical', finalDamage: extra, baseTotal: extra, multiplier: 1 });
    // A negative flat damage row takes damage off, first part first, to no less than 0 (the evaluator counts it the same way)
    for (let i = 0, owed = -extra; owed > 0 && i < parts.length; i += 1) {
      const taken = Math.min(owed, Math.max(0, parts[i].finalDamage));
      parts[i].finalDamage -= taken;
      owed -= taken;
    }
    const isArea = Boolean(option.area);
    for (const victimId of victimsOf(attacker, option, targetId)) {
      if (rt.get(victimId).dead) continue;
      land({ attacker, option, victimId, parts, isCrit, amazing, isArea, engagedRanged });
    }
  };

  /** Table 8 (p. 83): NPC against NPC replaces the d20. @returns {{ hit: boolean, bonus: number }} */
  const npcTable = (attacker, target, matchup) => {
    const face = rng.die(NPC_TABLE_SIDES);
    const { band, bonus } = npcTableBand(face, { floor });
    if (band === 'major_fail') rt.get(attacker.id).exposedRound = state.round;
    const hit = band === 'hit' || band === 'amazing' || (band === 'compare' && npcComparison(matchup.npcVsNpc).isHit);
    record({ actorId: attacker.id, targetId: target.id, action: 'table8', d20: face, outcome: band, note: logText('COG.CombatSim.Log.TableEight', { actor: attacker.name, target: target.name, band }) });
    return { hit, bonus };
  };

  /** Intervene (p. 82, p. 91): an ally with a spare Action adds its assist die to a Near Miss. @returns {number} the total after any help */
  const tryIntervene = (roller, total, check) => {
    for (const id of standingIds(SIDES.party)) {
      if (id === roller.id) continue;
      const helper = actors.get(id);
      const option = helper.options.find((o) => o.kind === KIND.intervene);
      if (!option || (!option.isFree && rt.get(id).actionsLeft < 1) || !usable(helper, option)) continue;
      if (!policies.party?.intervene?.(view, helper, { ...check, actorId: roller.id, total })) continue;
      if (!option.isFree) spend(id);
      payFor(helper, option);
      const assist = rollDiceSum(rng, parseDiceSum(option.assistFormula) ?? { terms: [] });
      record({ actorId: id, targetId: roller.id, action: KIND.intervene, total: total + assist, note: logText('COG.CombatSim.Log.Intervene', { actor: helper.name, target: roller.name }) });
      return total + assist;
    }
    return total;
  };

  /** Whether the combatant stands in the same band as a standing enemy (p. 84). */
  const isEngaged = (attacker) => standingIds(ENEMY[attacker.side]).some((id) => bandOf(zoneOf(attacker.id), zoneOf(id)) === 'engaged');

  /** A party-side attack (8.5.2): the d20, Intervene on a Near Miss, then the damage. */
  const partyAttack = (attacker, option, targetId) => {
    const target = actors.get(targetId);
    const matchup = matchupOf(attacker, option, target);
    const r = rt.get(attacker.id);
    r.attacksMade += 1;
    payFor(attacker, option);
    if (matchup.npcVsNpc) {
      const { hit, bonus } = npcTable(attacker, target, matchup);
      if (hit) strike(attacker, option, targetId, { bonusDamage: bonus });
      return;
    }
    // The option's own net count of Advantage rows (`resolveRowAdvantage`), else its mode
    let net = (Number.isFinite(option.toHit.advantageNet) ? option.toHit.advantageNet : stepsOf(option.toHit.advantage)) + matchup.advantage;
    if (r.advantageOn.delete(targetId) || rt.get(targetId).exposedRound === state.round) net += 1;
    if (isEngaged(attacker) && !isMeleeOption(option)) net -= 1;
    const face = d20(rng, d20ModeOf(Math.max(-1, Math.min(1, net))));
    let total = face + option.toHit.flat + rolledSum(option.toHit.diceParts) + matchup.toHitBonus + flatCheckOf(attacker) + flatBonuses(attacker.id).toHit;
    const naturals = option.naturals ?? null;
    let outcome = evaluateRollOutcome({ total, d20Result: face, targetDC: matchup.dc, naturals });
    if (outcome === COG_ROLL_OUTCOMES.NEAR_MISS) {
      total = tryIntervene(attacker, total, { dc: matchup.dc, d20: face });
      outcome = evaluateRollOutcome({ total, d20Result: face, targetDC: matchup.dc, naturals });
    }
    const hit = attackHits(total, matchup.dc, face, naturals);
    const base = { actorId: attacker.id, targetId, action: 'attack', d20: face, total, dc: matchup.dc, outcome };
    if (isCriticalFailFace(face, naturals) || outcome === COG_ROLL_OUTCOMES.MAJOR_FAILURE) {
      record({ ...base, note: logText('COG.CombatSim.Log.Fumble', { actor: attacker.name }) });
    }
    if (!hit) {
      record({ ...base, note: logText(outcome === COG_ROLL_OUTCOMES.NEAR_MISS ? 'COG.CombatSim.Log.NearMiss' : 'COG.CombatSim.Log.Miss', { actor: attacker.name, target: target.name }) });
      return;
    }
    const isCrit = isCriticalHitFace(face, naturals);
    strike(attacker, option, targetId, { isCrit, amazing: outcome === COG_ROLL_OUTCOMES.AMAZING_SUCCESS && !isCrit ? { floorBonus: floor } : null });
  };

  /** A mob-side attack (8.5.3): no roll; the Difficulty is in the matchup and the victim Evades it. */
  const mobAttack = (attacker, declaration) => {
    const option = optionOf(attacker, declaration.optionKey);
    let targetId = declaration.targetId;
    const ar = rt.get(attacker.id);
    if (ar.tauntedBy && isStanding(rt.get(ar.tauntedBy))) {
      targetId = ar.tauntedBy;
      ar.tauntedBy = null;
    }
    if (rt.get(targetId).dead) {
      record({ actorId: attacker.id, action: 'wasted', note: logText('COG.CombatSim.Log.Wasted', { actor: attacker.name }) });
      return;
    }
    const target = actors.get(targetId);
    const matchup = matchupOf(attacker, option, target);
    if (matchup.npcVsNpc) {
      const { hit, bonus } = npcTable(attacker, target, matchup);
      if (hit) strike(attacker, option, targetId, { bonusDamage: bonus });
      return;
    }
    strike(attacker, option, targetId, { engagedRanged: isEngaged(attacker) && !isMeleeOption(option) });
  };

  // -- the steps -----------------------------------------------------------------------------------------------------

  const startRound = () => {
    state.maxAlliesSeen = Math.max(state.maxAlliesSeen, countAllies());
    state.declared = [];
    for (const [id, actor] of actors) {
      const r = rt.get(id);
      r.actionsLeft = roundActions(actor, false);
      r.attacksMade = 0;
      r.done = false;
      const forfeits = actor.conditions.filter((c) => c.flags.includes(RULE_FLAGS.forfeitsAction));
      if (forfeits.length) {
        r.actionsLeft = Math.max(0, r.actionsLeft - forfeits.length);
        actor.conditions = actor.conditions.filter((c) => !forfeits.includes(c));
      }
    }
  };

  /** One move one zone toward (`toward`) or away from the enemy; a blocked move changes nothing. @returns {boolean} whether it moved */
  const moveOne = (actor, toward = true) => {
    const dir = TOWARD[actor.side] * (toward ? 1 : -1);
    const from = zoneOf(actor.id);
    const to = Math.max(-2, Math.min(2, from + dir));
    if (to === from) return false;
    const leavingClash = from === 0 && toward;
    if (leavingClash) {
      const inClash = (s) => standingIds(s).filter((id) => zoneOf(id) === 0).length;
      if (!canPass(inClash(actor.side), inClash(ENEMY[actor.side]))) return false;
    }
    zones[actor.id] = to;
    return true;
  };

  /** Entry effects of the auras in force on whoever stands in them now (8.7.3): temporary bars once, a heal over time once per member. */
  const syncAuras = () => {
    for (const entry of auras) {
      if (!auraRunning(entry)) continue;
      const { aura } = entry;
      for (const id of [entry.holderId, ...membersOfAura(entry).allies]) {
        const member = actors.get(id);
        if (aura.tempBars.slots > 0 && aura.tempBars.hpPerSlot > 0 && !entry.granted.has(id) && num(member.system.attributes.hp.tempBars.count) <= 0) {
          grantAuraTempBars(member, aura.tempBars);
          entry.granted.add(id);
        }
        if (aura.isHoT && aura.healBars > 0 && !entry.hotted.has(id)) {
          rt.get(id).hots.push({ by: entry.holderId, slots: aura.healBars, rounds: aura.hotRounds });
          entry.hotted.add(id);
        }
      }
    }
  };

  const doMove = (actor, toward) => {
    if (!usable(actor, { kind: 'move', key: 'move', actionType: 'move' })) throw new Error(`Combat simulator: ${actor.id} cannot move`);
    if (!moveOne(actor, toward)) return false;
    syncAuras();
    spend(actor.id);
    record({ actorId: actor.id, action: 'move', note: logText('COG.CombatSim.Log.Move', { actor: actor.name }) });
    return true;
  };

  /** Step 1: each mob-side combatant declares its Moves and attacks. */
  const declarationStep = () => {
    state.step = STEP.declaration;
    for (const id of inActingOrder(standingIds(SIDES.mobs))) {
      const actor = actors.get(id);
      const r = rt.get(id);
      const budget = r.actionsLeft + MAX_DECLARATIONS;
      for (let asked = 0; asked < budget && r.actionsLeft > 0 && !winner(); asked += 1) {
        const action = policies.mobs.declare(view, actor);
        if (!action) break;
        if (action.kind === 'move') {
          if (!doMove(actor, action.toward !== false)) break;
        } else if (action.kind === KIND.attack) {
          const option = optionOf(actor, action.optionKey);
          const target = actors.get(action.targetId);
          if (!option || option.kind !== KIND.attack || !target || !usable(actor, option)) throw new Error(`Combat simulator: ${id} declared an attack it cannot make`);
          if (actor.actions.attackCap !== null && r.attacksMade >= actor.actions.attackCap) {
            record({ actorId: id, action: 'over-cap', note: logText('COG.CombatSim.Log.OverCap', { actor: actor.name }) });
            continue;
          }
          if (rt.get(target.id).dead || side(target.id) === actor.side || !reachable(actor, option, target)) throw new Error(`Combat simulator: ${id} declared an attack on a target it cannot reach`);
          spend(id);
          r.attacksMade += 1;
          payFor(actor, option);
          state.declared.push({ attackerId: id, optionKey: option.key, targetId: target.id });
        } else if (action.kind === KIND.command) {
          // A mob-side controller orders its uncommanded minions with one of its Actions (8.9.4); the order lasts the fight
          const option = requireOption(actor, action, KIND.command);
          command(actor, option);
        } else {
          throw new Error(`Combat simulator: a mob cannot declare "${action.kind}"`);
        }
      }
    }
  };

  /** A heal Action: restores slots to its target (or every ally it reaches). */
  const heal = (actor, option, targetId) => {
    spend(actor.id);
    payFor(actor, option);
    stats[actor.id].healingCastsUsed += 1;
    const rolled = rollHealSlots(option.heal.parsed, { mods: option.heal.mods, rank: option.heal.rank, bonus: option.heal.bonus }, rng);
    const slots = rolled && !rolled.full ? rolled.bars + num(option.bonusSlots) : 0;
    const targets = option.singleTarget === false ? view.alliesOf(actor).filter((id) => reaches(option.reachFeet, zoneOf(actor.id), zoneOf(id))) : [targetId];
    for (const id of targets) {
      if (num(option.hotRounds) > 0 && slots > 0) {
        // A heal over time (Clean Up 100, p. 80) rolls once now and restores that many slots each round, with no instant heal
        rt.get(id).hots.push({ by: actor.id, slots, rounds: num(option.hotRounds) });
        record({ actorId: actor.id, targetId: id, action: 'hot', slots, note: logText('COG.CombatSim.Log.HotStart', { actor: actor.name, target: nameOf(id), slots, rounds: option.hotRounds }) });
        continue;
      }
      const done = applyHeal(actors.get(id), rt.get(id), { slots, full: Boolean(rolled?.full) });
      stats[actor.id].healingDone += done.slots;
      stats[id].slotsHealed += done.slots;
      record({ actorId: actor.id, targetId: id, action: 'heal', slots: done.slots, note: logText('COG.CombatSim.Log.Heal', { actor: actor.name, target: nameOf(id), slots: done.slots }) });
    }
  };

  const drink = (actor, option, targetId) => {
    spend(actor.id);
    const r = rt.get(actor.id);
    r.quantity[option.key] -= 1;
    r.lastPotion = { combatId: SIM_COMBAT_ID, round: state.round };
    stats[actor.id].potionsUsed += 1;
    const done = applyHeal(actors.get(targetId), rt.get(targetId), { slots: num(option.bars) });
    stats[actor.id].healingDone += done.slots;
    stats[targetId].slotsHealed += done.slots;
    record({ actorId: actor.id, targetId, action: 'potion', slots: done.slots, note: logText('COG.CombatSim.Log.Potion', { actor: actor.name, slots: done.slots }) });
  };

  /** An order: the controller's Action, then every minion it reaches is commanded (or, for a split creature, a check decides). */
  const command = (actor, option) => {
    const reached = orderable(option);
    spend(actor.id);
    payFor(actor, option);
    if (!option.checked) {
      for (const id of reached) rt.get(id).commanded = true;
      record({ actorId: actor.id, targetId: reached[0], action: 'command', note: reached.map((id) => logText('COG.CombatSim.Log.Command', { actor: actor.name, target: nameOf(id) })).join(' ') });
      return;
    }
    const face = d20(rng);
    const dc = commandDifficulty({ floor });
    let total = face + num(option.checkFlat) + flatCheckOf(actor);
    if (evaluateRollOutcome({ total, d20Result: face, targetDC: dc, naturals: null }) === COG_ROLL_OUTCOMES.NEAR_MISS) total = tryIntervene(actor, total, { dc, d20: face });
    const settled = settleCommandCheck({ total, d20: face, dc, commanded: option.minionIds.filter((id) => rt.get(id).commanded), group: option.minionIds });
    for (const id of settled.commanded) if (!rt.get(id).dead) rt.get(id).commanded = true;
    record({ actorId: actor.id, targetId: option.minionIds[0], action: 'command', d20: face, total, dc, outcome: settled.outcome, note: logText('COG.CombatSim.Log.Command', { actor: actor.name, target: nameOf(option.minionIds[0]) }) });
  };

  /** A flat buff lands on its targets as a condition carrying a `flat` record (8.7.4); a second cast renews it. */
  const castBuff = (actor, option, targetId) => {
    const targets = option.targets === 'self' ? [actor.id] : option.targets === 'one' ? [targetId ?? actor.id] : view.alliesOf(actor).filter((id) => isStanding(rt.get(id)) && reaches(option.reachFeet, zoneOf(actor.id), zoneOf(id)));
    spend(actor.id);
    payFor(actor, option);
    for (const id of targets) {
      const target = actors.get(id);
      if (rt.get(id).dead) continue;
      target.conditions = [...target.conditions.filter((c) => c.id !== option.buff.id), structuredClone(option.buff)];
      record({ actorId: actor.id, targetId: id, action: 'buff', note: logText('COG.CombatSim.Log.BuffCast', { actor: actor.name, target: target.name, buff: option.buff.name || option.buff.id }) });
    }
  };

  const requireOption = (actor, action, kind) => {
    const option = optionOf(actor, action.optionKey);
    if (!option || option.kind !== kind || !usable(actor, option)) throw new Error(`Combat simulator: ${actor.id} chose a ${kind} it cannot use`);
    if (!option.isFree && rt.get(actor.id).actionsLeft < 1) throw new Error(`Combat simulator: ${actor.id} has no Action left`);
    return option;
  };

  /** Run one party Action; the shared kinds of Step 2 and Step 4. @returns {boolean} whether it was taken (a blocked Move is not) */
  const partyAction = (actor, action, inInterrupts) => {
    const r = rt.get(actor.id);
    switch (action.kind) {
      case KIND.attack: {
        if (inInterrupts) throw new Error('Combat simulator: an attack is not an interrupt');
        const option = requireOption(actor, action, KIND.attack);
        const target = actors.get(action.targetId);
        if (!target || rt.get(target.id).dead || target.side === actor.side || !reachable(actor, option, target)) throw new Error(`Combat simulator: ${actor.id} attacked a target it cannot reach`);
        if (actor.actions.attackCap !== null && r.attacksMade >= actor.actions.attackCap) throw new Error(`Combat simulator: ${actor.id} has no attack left`);
        spend(actor.id);
        partyAttack(actor, option, target.id);
        return true;
      }
      case KIND.heal: {
        const option = requireOption(actor, action, KIND.heal);
        const target = actors.get(action.targetId ?? actor.id);
        if (!target || target.side !== actor.side || !reaches(option.reachFeet, zoneOf(actor.id), zoneOf(target.id))) throw new Error(`Combat simulator: ${actor.id} healed a target it cannot reach`);
        heal(actor, option, target.id);
        return true;
      }
      case KIND.potion:
        drink(actor, requireOption(actor, action, KIND.potion), action.targetId ?? actor.id);
        return true;
      case 'move':
        if (inInterrupts) throw new Error('Combat simulator: a move is not an interrupt');
        return doMove(actor, action.toward !== false);
      case KIND.evade: {
        if (!inInterrupts || r.evading || r.actionsLeft < 1 || flagsOf(actor.id).has(RULE_FLAGS.noActions) || heldBack(actor, 'evade')) throw new Error(`Combat simulator: ${actor.id} cannot take the Evade Action`);
        spend(actor.id);
        r.evading = true;
        return true;
      }
      case KIND.taunt: {
        if (!inInterrupts) throw new Error('Combat simulator: Taunt is an interrupt');
        const option = requireOption(actor, action, KIND.taunt);
        const mob = actors.get(action.targetId);
        if (!mob || mob.side === actor.side || rt.get(mob.id).dead || !reaches(option.range?.feet, zoneOf(actor.id), zoneOf(mob.id))) throw new Error(`Combat simulator: ${actor.id} taunted a target out of reach`);
        if (!option.isFree) spend(actor.id);
        payFor(actor, option);
        const face = d20(rng);
        const dc = opposedDifficulty({ mod: mob.system.abilities.int.mod, floor });
        let total = face + num(option.checkFlat) + flatCheckOf(actor);
        // A Near Miss on the Taunt check is offered to Intervene like an attack's (p. 82)
        if (evaluateRollOutcome({ total, d20Result: face, targetDC: dc, naturals: null }) === COG_ROLL_OUTCOMES.NEAR_MISS) total = tryIntervene(actor, total, { dc, d20: face });
        const won = total >= dc;
        if (won) rt.get(mob.id).tauntedBy = actor.id;
        record({ actorId: actor.id, targetId: mob.id, action: KIND.taunt, d20: face, total, dc, outcome: won ? 'success' : 'failure', note: logText('COG.CombatSim.Log.Taunt', { actor: actor.name, target: mob.name }) });
        return true;
      }
      case KIND.guide: {
        if (inInterrupts) throw new Error('Combat simulator: guiding is not an interrupt');
        const option = requireOption(actor, action, KIND.guide);
        const pet = actors.get(option.companionId);
        spend(actor.id);
        payFor(actor, option);
        const face = d20(rng);
        const dc = guideDifficulty({ intMod: pet.system.abilities.int.mod, floor });
        let total = face + num(option.checkFlat) + flatCheckOf(actor);
        if (evaluateRollOutcome({ total, d20Result: face, targetDC: dc, naturals: null }) === COG_ROLL_OUTCOMES.NEAR_MISS) total = tryIntervene(actor, total, { dc, d20: face });
        const { outcome, state } = settleGuide({ total, d20: face, dc });
        if (state !== START_GUIDANCE) rt.get(pet.id).guidance = state;
        record({ actorId: actor.id, targetId: pet.id, action: 'guide', d20: face, total, dc, outcome, note: logText('COG.CombatSim.Log.Guide', { actor: actor.name, target: pet.name, state }) });
        return true;
      }
      case KIND.command:
        if (inInterrupts) throw new Error('Combat simulator: commanding is not an interrupt');
        command(actor, requireOption(actor, action, KIND.command));
        return true;
      case KIND.aura: {
        if (inInterrupts) throw new Error('Combat simulator: raising an aura is not an interrupt');
        const option = requireOption(actor, action, KIND.aura);
        spend(actor.id);
        payFor(actor, option);
        // An aura that heals counts as healing the party spent; one already on at the snapshot (the `onAtStart` entries) does not
        if (num(option.aura.healBars) > 0) stats[actor.id].healingCastsUsed += 1;
        auras.push({ holderId: actor.id, aura: option.aura, roundsLeft: option.aura.roundsLeft, granted: new Set(), hotted: new Set() });
        record({ actorId: actor.id, action: 'aura', note: logText('COG.CombatSim.Log.AuraCast', { actor: actor.name }) });
        syncAuras();
        return true;
      }
      case KIND.buff: {
        if (inInterrupts) throw new Error('Combat simulator: a buff is not an interrupt');
        const option = requireOption(actor, action, KIND.buff);
        const target = actors.get(action.targetId ?? actor.id);
        if (option.targets === 'one' && (!target || target.side !== actor.side || !reaches(option.reachFeet, zoneOf(actor.id), zoneOf(target.id)))) throw new Error(`Combat simulator: ${actor.id} buffed a target it cannot reach`);
        castBuff(actor, option, target?.id);
        return true;
      }
      case KIND.catcher: {
        if (!inInterrupts) throw new Error('Combat simulator: Catcher is an interrupt');
        const option = requireOption(actor, action, KIND.catcher);
        const ally = actors.get(action.targetId);
        if (!ally || ally.side !== actor.side || ally.id === actor.id || !reaches(option.range?.feet, zoneOf(actor.id), zoneOf(ally.id))) throw new Error(`Combat simulator: ${actor.id} guarded an ally out of reach`);
        // Question 5142 b: guarding costs nothing yet; the Action (and any Mana) is spent when the guard catches a hit (`land`)
        rt.get(ally.id).catchers.push({ id: actor.id, option });
        return true;
      }
      default:
        throw new Error(`Combat simulator: unknown Action "${action.kind}"`);
    }
  };

  /** Step 2: crawler interrupts, before any mob attack lands. */
  const interruptStep = () => {
    state.step = STEP.interrupts;
    for (const id of inActingOrder(standingIds(SIDES.party))) {
      const actor = actors.get(id);
      // A free interrupt (`isFree`) needs no Action, so a combatant out of Actions may still have one to take
      const mayInterrupt = () => rt.get(id).actionsLeft >= 1 || actor.options.some((o) => o.isFree);
      if (!mayInterrupt()) continue;
      for (const action of policies.party.interrupts?.(view, actor) ?? []) {
        if (winner()) break;
        // Each action is checked on its own: one that costs an Action is skipped when none is left, a free one is still taken
        const free = action.kind !== KIND.evade && optionOf(actor, action.optionKey)?.isFree === true;
        if (!free && rt.get(id).actionsLeft < 1) continue;
        partyAction(actor, action, true);
      }
    }
  };

  /** Step 3: each declared attack resolves, in declaration order. */
  const resolutionStep = () => {
    state.step = STEP.resolution;
    for (const declaration of state.declared) {
      if (winner()) return;
      const attacker = actors.get(declaration.attackerId);
      if (!isStanding(rt.get(attacker.id))) continue;
      mobAttack(attacker, declaration);
    }
  };

  /**
   * Step 4: the party's remaining Actions, one at a time until nobody has one to take. The party policy names which ready crawler
   * acts next (`nextActor(view, ready)`, one id of `ready`, which lists them in acting order); a policy with none (`rosterOrder`) plays them round-robin in that order: each acts once, then the pass repeats.
   */
  const actionStep = (surprise = false) => {
    state.step = surprise ? STEP.surprise : STEP.actions;
    const readyIds = () => inActingOrder(standingIds(SIDES.party)).filter((id) => {
      const r = rt.get(id);
      const actor = actors.get(id);
      // A pet nobody has guided, or a minion nobody has commanded, waits: its owner may still guide or command it later this step
      return !r.done && r.actionsLeft >= 1 && !flagsOf(id).has(RULE_FLAGS.noActions) && !(heldBack(actor, 'attack') && heldBack(actor, 'evade'));
    });
    // The round-robin fallback plays each pass in the order the pass began with: a crawler healed from Dying mid-pass joins the next one
    let pass = [];
    for (let turns = 0; turns < MAX_PASSES * actors.size && !winner(); turns += 1) {
      const ready = readyIds();
      if (!ready.length) return;
      let id;
      if (policies.party.nextActor) id = policies.party.nextActor(view, ready);
      else {
        pass = pass.filter((x) => ready.includes(x));
        if (!pass.length) pass = [...ready];
        id = pass.shift();
      }
      if (!ready.includes(id)) throw new Error(`Combat simulator: the party policy named ${id} to act, who is not ready`);
      const r = rt.get(id);
      const actor = actors.get(id);
      const action = policies.party.act?.(view, actor);
      if (!action || !partyAction(actor, action, false)) r.done = true;
    }
  };

  /**
   * Clean Up 150: each aura in force pulses once. Its heal goes to the holder and every ally inside (a heal over time was set
   * on entry instead); its one damage roll lands on every enemy inside through the hit pipeline, DR and Resistances as usual.
   */
  const auraPulse = () => {
    state.step = STEP.cleanUp;
    for (const entry of [...auras]) {
      if (!auraRunning(entry)) continue;
      const { aura } = entry;
      const holder = actors.get(entry.holderId);
      const members = membersOfAura(entry);
      if (aura.healBars > 0 && !aura.isHoT) {
        for (const id of [entry.holderId, ...members.allies]) {
          const done = applyHeal(actors.get(id), rt.get(id), { slots: aura.healBars });
          stats[entry.holderId].healingDone += done.slots;
          stats[id].slotsHealed += done.slots;
          record({ actorId: entry.holderId, targetId: id, action: 'aura-heal', slots: done.slots, note: logText('COG.CombatSim.Log.AuraHeal', { actor: holder.name, target: nameOf(id), slots: done.slots }) });
        }
      }
      const rolled = members.enemies.length ? rollAuraDamage(rng, aura, { floor, hpPerBar: holder.system.attributes.hp.hpPerBar }) : null;
      if (!(rolled > 0)) continue;
      for (const id of members.enemies) {
        if (rt.get(id).dead) continue;
        const victim = actors.get(id);
        const wasDying = rt.get(id).dying !== null;
        const hit = resolveHit({ target: victim, matchup: matchupOf(holder, { key: aura.key }, victim), parts: [{ type: aura.damage.type || 'Physical', finalDamage: rolled }] });
        stats[id].slotsLost += hit.slotsLost;
        stats[holder.id].damageDealt += hit.actualDamage;
        record({ actorId: holder.id, targetId: id, action: 'aura-hit', damage: hit.actualDamage, slots: hit.slotsLost, note: logText('COG.CombatSim.Log.AuraDamage', { actor: holder.name, target: victim.name, slots: hit.slotsLost }) });
        noteDowned(id, settleHit(victim, rt.get(id), hit, wasDying));
      }
    }
  };

  /** Step 5: round-end effects (100), durations and the Dying countdown (200), cooldowns, and the round's stances end. */
  const cleanUpStep = () => {
    state.step = STEP.cleanUp;
    for (const id of livingIds()) {
      const actor = actors.get(id);
      for (const event of tickConditions(actor, rt.get(id), { rng, floor })) {
        if (event.avoided) {
          record({ actorId: id, targetId: id, action: 'tick', note: logText('COG.CombatSim.Log.TickAvoided', { target: actor.name }) });
          continue;
        }
        stats[id].slotsLost += event.hit.slotsLost;
        record({ actorId: id, targetId: id, action: 'tick', damage: event.hit.actualDamage, slots: event.hit.slotsLost, note: logText('COG.CombatSim.Log.Tick', { target: actor.name, damage: event.damage }) });
        noteDowned(id, event.state);
      }
    }
    for (const id of livingIds()) {
      const r = rt.get(id);
      for (const hot of r.hots) {
        const done = applyHeal(actors.get(id), r, { slots: hot.slots });
        stats[hot.by].healingDone += done.slots;
        stats[id].slotsHealed += done.slots;
        hot.rounds -= 1;
        record({ actorId: hot.by, targetId: id, action: 'hot', slots: done.slots, note: logText('COG.CombatSim.Log.HotTick', { target: nameOf(id), slots: done.slots }) });
      }
      r.hots = r.hots.filter((hot) => hot.rounds > 0);
    }
    auraPulse();
    for (const id of livingIds()) {
      const r = rt.get(id);
      const counted = countDown(actors.get(id), r);
      noteDowned(id, { downed: false, died: counted.died });
      r.evading = false;
      r.tauntedBy = null;
      r.catchers = [];
      for (const key of Object.keys(r.cooldowns)) r.cooldowns[key] = Math.max(0, r.cooldowns[key] - 1);
    }
    // The auras count their rounds down with the other durations (200) and end at 0; a worn aura (`roundsLeft: null`) lasts the fight
    for (const entry of auras) if (entry.roundsLeft !== null) entry.roundsLeft -= 1;
    auras.splice(0, auras.length, ...auras.filter((entry) => entry.roundsLeft === null || entry.roundsLeft > 0));
  };

  // -- the fight -----------------------------------------------------------------------------------------------------

  // Who starts inside an aura it was not given the entry effects of (a combatant that stands in it from the first round)
  syncAuras();
  let decided = winner();
  if (!decided && fight.surprise === SIDES.party) {
    state.round = 1;
    record({ action: 'surprise', note: logText('COG.CombatSim.Log.Surprise') });
    for (const [id, actor] of actors) {
      const r = rt.get(id);
      r.actionsLeft = actor.side === SIDES.party ? roundActions(actor, true) : 0;
      r.done = false;
    }
    actionStep(true);
    decided = winner();
  }
  let rounds = 0;
  const limit = Number(fight.maxRounds) > 0 ? Number(fight.maxRounds) : MAX_ROUNDS;
  while (!decided && rounds < limit) {
    rounds += 1;
    state.round = rounds;
    startRound();
    declarationStep();
    for (const step of [interruptStep, resolutionStep, actionStep, cleanUpStep]) {
      if (winner()) break;
      step();
    }
    decided = winner();
  }
  for (const [id, actor] of actors) {
    if (rt.get(id).dead && !stats[id].died && actor.system.attributes.hp.max > 0) stats[id].died = true;
  }
  // The healing the party spent (Question 5134 d, 5141 b): potions drunk (`consumablesUsed`) and heals and healing auras cast (`healingCastsUsed`)
  const party = [...actors.values()].filter((a) => a.side === SIDES.party);
  const consumablesUsed = party.reduce((sum, a) => sum + stats[a.id].potionsUsed, 0);
  const healingCastsUsed = party.reduce((sum, a) => sum + stats[a.id].healingCastsUsed, 0);
  const healsUsed = consumablesUsed + healingCastsUsed;
  return { winner: decided ?? 'none', rounds, perActor: stats, consumablesUsed, healingCastsUsed, healsUsed, log };
}
