/**
 * Sprinter RPG — applying damage to one target (3.43 B2; moved from `COGCombatMetrics`).
 *
 * `COGDamage.applyDamageToTarget` is the one place a hit lands: it runs the pure stages of damage-math.mjs, writes the
 * target, credits a kill, logs the metrics and stores the undo record. It is an object, not a bare function, so tests
 * and callers can patch it the way they patched the old static.
 */

import { COGCombatMetrics } from '../combat-metrics.mjs';
import { COGSessionEngine } from '../session/session-engine.mjs';
import { isApplicationId, newApplicationId, snapshotHpPools, appendDamageUndoRecord } from '../../utils/damage/damage-undo.mjs';
import { creditKill, awardKillPopularity, fireKillTriggers, killContextFor } from './kill-credit.mjs';
import { onLethalDamage, onHealthThreshold } from './transform-cues.mjs';
import { isDying, tickDying, dyingHitTicks, zeroHealthOutcome, ZERO_HEALTH } from './dying.mjs';
import { noticePatronDeath } from './patron-notices.mjs';
import { spendActivationUses, openAutoWindows } from './buff-activation.mjs';
import { endEmptiedSource, settleAfterSlotLoss } from './duration-expiry.mjs';
import { publicDebuffName } from '../../utils/effects/debuff-mask.mjs';
import { collectDamageCaps } from '../../utils/roll/damage-modifiers.mjs';
import { collectDamageReflections, collectDamageRetaliations, earnedReflections } from '../../utils/damage/damage-reflection.mjs';
import {
  hitFactors, targetDamageContexts, damageBucketsFor, typeEntriesFor, capEntries, addDamageTaken, totalDrFor, spendDr, spendHpPools, hpPoolUpdates, perTargetRecord
} from './damage-math.mjs';
import { evadeFailDegree } from '../../utils/attack/evade-degrees.mjs';
import { damageTriggerEventsOf } from '../../utils/damage/damage-trigger-events.mjs';
import { topSlotAddOf } from '../../utils/damage/slot-math.mjs';
import { activeCombatFor } from '../combat/combatants.mjs';
import { fireDamageTriggers } from './damage-triggers.mjs';

/**
 * Log the hit in the combat metrics (when an attacker or damage exists) and, if that did not log, in the session ledger.
 * @param {object} p
 * @returns {Promise<object|null>} the metrics call's result
 */
async function recordDamageMetrics({ combat, attackerActor, targetActor, adjustedRaw, dr, actualDamage, attackName, attackType, appId, lethal }) {
  // Record in combat metrics if attacker provided
  let loggedMetrics = null;
  if (attackerActor) {
    loggedMetrics = await COGCombatMetrics.recordActualDamage({
      combat,
      attackerActor,
      targetActor,
      rawDamage: adjustedRaw,
      dr,
      actualDamage,
      attackName,
      attackType,
      applicationId: appId,
      targetUuid: targetActor.uuid ?? null,
      lethal
    });
  } else if (targetActor && actualDamage > 0) {
    loggedMetrics = await COGCombatMetrics.recordDamageTaken({
      combat,
      targetActor,
      attackerActor: null,
      actualDamage,
      applicationId: appId,
      targetUuid: targetActor.uuid ?? null
    });
  }

  // Always ensure damage logs to session progression even if out of combat
  if ((!loggedMetrics || !loggedMetrics.logged) && actualDamage > 0) {
    try {
      await COGSessionEngine.recordDamage({
        attackerActor,
        targetActor,
        actualDamage,
        attackName,
        type: attackType,
        applicationId: appId,
        lethal
      });
    } catch (_) {}
  }
  return loggedMetrics;
}

/**
 * Store one damage undo record on the target. A failure is logged, never thrown.
 * @param {Actor} targetActor
 * @param {object} record
 * @returns {Promise<void>}
 */
async function recordUndo(targetActor, record) {
  try {
    await appendDamageUndoRecord(targetActor, record);
  } catch (err) {
    console.error('Sprinter RPG | Could not record the damage undo record:', err);
  }
}

/** The undo record of one application. Reads `game.user` and the clock. */
function undoRecordOf({ appId, messageId, attackerActor, attackName, actualDamage, per, killTrophy, lethal = false, dyingTicked = false, killContext = null, before, after, reflect = null, retaliate = null, damageTriggerEvents = [] }) {
  return {
    applicationId: appId,
    messageId: messageId ?? null,
    at: Date.now(),
    appliedBy: game.user?.id ?? null,
    appliedByGM: Boolean(game.user?.isGM),
    attackerUuid: attackerActor?.uuid ?? null,
    attackName,
    actualDamage,
    damageParts: per.damagePartsApplied,
    targetLines: per.lines,
    evade: per.evadeRecord,
    rollContext: per.perTargetContext,
    killTrophy,
    lethal: Boolean(lethal),
    dyingTicked: Boolean(dyingTicked),
    // what the GM rebuilds the kill-Popularity context from, so a request's own tags are never trusted (3.56o)
    killContext,
    killAwarded: false,
    // set once the kill's event triggers (a heal, gold) have fired, so a second click or a replayed request fires nothing
    triggersFired: false,
    // 10.99m (D7.4): the trigger events this application may fire on its target, decided once here; the relay fires only these
    damageTriggerEvents,
    before,
    after,
    reflect,
    retaliate,
    undoneAt: null,
    undoneBy: null
  };
}

/** The result object of an application. */
function damageResult({ appId, targetActor, adjustedRaw, dr, pools, hpPerBar, reflections, retaliations, damageType, damageBuckets, typeBreakdown, isImmune, isResistant, loggedMetrics, stageA, per, dying = null, lethalNow = false }) {
  return {
    applicationId: appId,
    targetId: targetActor.id,
    targetName: targetActor.name,
    rawDamage: adjustedRaw,
    dr,
    effectiveDR: dr,
    damageAfterDR: pools.damageAfterDR,
    netDamage: pools.damageAfterDR,
    hpPerBar,
    barsRemoved: pools.barsRemoved,
    slotsLost: pools.slotsLost,
    reflections,
    retaliations,
    excessDamage: pools.excessDamage,
    damageToHp: pools.damageToHp,
    tempDamage: pools.tempDamage,
    tempBarsDamage: pools.tempBarsDamage,
    tempBarsRemaining: pools.tbCount,
    tempBarsRemainingHp: pools.tempBarsRemainingHp,
    tempBarsElement: pools.tbElement,
    tempBarsPassed: pools.passedDamage,
    actualDamage: pools.actualDamage,
    isLethal: pools.isLethal,
    lethalNow,
    newHp: pools.newHp,
    tempRemaining: pools.tempRemaining,
    damageType,
    typedDamage: damageBuckets,
    typeBreakdown,
    isImmune,
    isResistant,
    loggedMetrics,
    dying,
    perTarget: { context: per.perTargetContext, matchedRowKeys: [...stageA.matchedRowKeys], lines: per.lines, parts: per.damagePartsApplied, evade: per.evadeRecord, amazing: per.amazingRecord }
  };
}

/**
 * The `spellBaseCap` rows of the target against this hit: cut the entries to the card's Rank 1 base (`capEntries`).
 * @returns {{ stage: string, text: string }|null} the breakdown line, null when no row matched
 */
function applySpellBaseCap(targetActor, entries, defenseContext, spellBase) {
  const caps = collectDamageCaps(targetActor, defenseContext);
  if (caps.length === 0) return null;
  const label = caps.map(c => c.label).join(', ');
  if (!spellBase) return { stage: 'defense', text: `${label}: Rank 1 base unknown, GM adjudicates`.slice(0, 160) };
  const { capped, before, after } = capEntries(entries, spellBase.total);
  return { stage: 'defense', text: capped ? `${label}: cut to the Rank 1 base, ${before} → ${after}` : `${label}: within the Rank 1 base (${spellBase.total})` };
}

/**
 * A hit that emptied temporary bars a Skill or spell on the target granted ends that item (the shield is gone, so is the spell).
 * @returns {Promise<{ stage: string, text: string }|null>} the breakdown line, null when nothing ended
 */
async function endShieldSource(targetActor, before, pools) {
  const bars = before.tempBars;
  if (!bars?.sourceUuid || !(bars.count > 0) || pools.tbCount !== 0 || !pools.hasTempBars) return null;
  if (!(await endEmptiedSource(targetActor, bars.sourceUuid))) return null;
  return { stage: 'defense', text: `${bars.source || 'The shield'} is spent and ends`.slice(0, 160) };
}

/**
 * A hit that cost slots ends the items set to end on slot loss (Terrified).
 * @returns {Promise<{ stage: string, text: string }[]>} one breakdown line per item ended
 */
async function endOnSlotLoss(targetActor, pools) {
  if (!(pools.slotsLost >= 1)) return [];
  const ended = await settleAfterSlotLoss(targetActor, pools.slotsLost);
  return ended.map(item => ({ stage: 'defense', text: `${publicDebuffName(item)} ends (lost a slot)`.slice(0, 160) }));
}

/** The GM's Health card for a form row this hit reaches (see `onHealthThreshold`). */
async function postHealthCue(targetActor, { before, after, appId }) {
  await onHealthThreshold(targetActor, { before, after, max: Number(targetActor.system?.attributes?.hp?.max), appId });
}

export const COGDamage = {
  /**
   * Apply damage to a target actor, accounting for DR, Temp HP, and full damage bars.
   * Only full damage bars (rounded down) are removed from regular HP; excess damage is ignored.
   * @param {object} params
   * @param {Actor} params.targetActor
   * @param {number} params.rawDamage
   * @param {Actor} [params.attackerActor=null]
   * @param {string} [params.attackName='Attack']
   * @param {string} [params.attackType='Melee']
   * @param {boolean} [params.ignoreDR=false]
   * @param {number} [params.multiplier=1]
   * @param {Combat} [params.combat=null]
   * @param {Array<{type: string, amount: number}>|null} [params.parts=null] the damage card's per-part amounts; they take
   *   the place of `typedDamage` and are summed per damage type
   * @param {object|string|null} [params.rollContext=null] the attack's serialized roll context (a parsed card context). Its
   *   unprefixed tags join a `defense` context for this target, whose `attacker.*` tags come from the attacker actor
   *   (or, when it no longer resolves, from the card's own `self.*`) and whose `self.*` tags are the target's
   * @param {boolean} [params.isCrit=false] the clicked button is the Critical Hit one: the card context is retargeted with
   *   `situation.critical_hit` (and the attacker's crit-only rows match) only then, whatever the roll was
   * @param {Array<object>|null} [params.targetRows=null] the card's snapshotted target rows (`parseTargetRows`); matched
   *   against this target's tags (Stage A) and applied to `parts` from their rolled bases
   * @param {Array<object>|null} [params.clickTargets=null] the click's batch (`clickTargetsOf`), for apply-time scalars that
   *   count the tokens the card is applied to; a direct call is a batch of one
   * @param {object|null} [params.evade=null] this target's linked Evade (`findEvadeFor` plus `ignored`): its multiplier scales
   *   the damage after the button's, before DR; an ignored one is only recorded
   * @param {{ floorBonus: number, triggers?: object[], forced?: boolean }|null} [params.amazing=null] this target is an Amazing
   *   Success on the attack (E6.9, judged by the caller; ignored on a Critical Hit click or a fully evaded hit). The
   *   Floor number joins the first damage type the target is not immune to, after the multipliers and before DR, and the
   *   context is retargeted with `situation.amazing_success`
   * @param {{ formula: string, total: number, type: string }|null} [params.spellBase=null] the spell damage card's Rank 1 base
   *   (`parseSpellBase`): a `spellBaseCap` row of the target cuts a matching hit to its
   *   total after the multiplier, the Evade and the Floor bonuses and before DR; a matching hit with no base is not cut
   * @param {boolean} [params.final=false] the figure is the HP the GM said was lost, whatever the target wears (10.76, Question 5175 d). Skipped: DR of every kind
   *   (Anti-Piercing gear, an interrupt's, a row's), the target's reductions, Vulnerability and Immunity, "+N damage taken" rows, the spell
   *   base cap and the Health Bar factor (Double Con Mod, `healthBarAdd`). Kept: Temp HP and general temporary bars absorbing first (an
   *   element-limited or `passTag` pool still takes only what its element or tag lets through), whole Health Bars (rounded down, the excess
   *   ignored, with a `topSlotAdd` row's enlarged top slot still counted), the open and spent `hit` windows, Dying and death, the undo
   *   record, combat metrics or the ledger entry, and the chat cards
   * @param {number} [params.extraDr=0] "+N DR against the triggering attack" from the target's interrupt to this one attack
   *   (`findInterceptionFor`); added to the DR, ignored by Armor-Piercing
   * @param {string} [params.extraDrLabel=''] the interrupt's name, for the breakdown line
   * @param {number} [params.slotLoss=0] slot-loss mode (Damage Reflection): the target loses this many Health Bar slots,
   *   temporary slots first and then regular ones. No parts, DR, resistance or Evade pass; undo, metrics and lethal
   *   handling are the same as for damage. Never earns a reflection of its own.
   * @param {boolean} [params.intercepting=false] the target caught this hit (Catcher): its defence context carries `situation.intercepting`
   * @param {boolean} [params.noTriggers=false] this application earns no reflect or retaliate offer (the damage a retaliation
   *   itself deals, so offers never chain)
   * @param {boolean} [params.interactive=true] `false`: the kill's Popularity and event triggers ask no Rule Break prompt (the bridge's calls)
   * @param {string|null} [params.applicationId=null] application id for damage undo (generated when absent)
   * @param {string|null} [params.messageId=null] chat message the application came from (informational)
   * @param {((hit: { typeBreakdown: object, typedDamage: object }) => Promise<string[]>)|null} [params.resolveLethal=null] the hit's kill-rider refs, asked only when this hit puts a
   *   crawler or mercenary at 0 (Dying); they travel in the downing record and land at the death. `lethalNow` in the result
   *   says the target died at once, and the caller lands its kill riders then.
   * @returns {Promise<object>} `slotsLost` is the regular bars removed plus the temporary slots emptied by this application;
   *   `reflections` the target's `reflect` rows that number reaches (D4, Q164)
   */
  async applyDamageToTarget({ targetActor, rawDamage, attackerActor = null, attackName = 'Attack', attackType = 'Melee', ignoreDR = false, final = false, multiplier = 1, combat = null, damageType = '', typedDamage = null, parts = null, rollContext = null, isCrit = false, targetRows = null, clickTargets = null, evade = null, amazing = null, spellBase = null, extraDr = 0, extraDrLabel = '', slotLoss = 0, intercepting = false, noTriggers = false, interactive = true, applicationId = null, messageId = null, resolveLethal = null }) {
    if (!targetActor) return { error: 'No target actor' };

    // A `hit` window the previous hit spent closes before this hit reads the target's rows
    await spendActivationUses(targetActor, [], { event: 'hit', settleOnly: true });
    const appId = isApplicationId(applicationId) ? applicationId : newApplicationId();
    const before = snapshotHpPools(targetActor);
    const factors = hitFactors({ multiplier, evade, amazing, isCrit, slotLoss });
    // A row naming an Evade degree is judged against this target's own Evade.
    const evadeDegree = evadeFailDegree(evade);
    const contextsOf = () => targetDamageContexts({
      targetActor, attackerActor, rollContext, isCrit, amazingOn: factors.amazingOn, targetRows, clickTargets, parts, intercepting, evadeDegree
    });
    let contexts = contextsOf();
    // An `auto` window of the target opens at this hit, before its rows are read (a window opened has changed the context)
    if (await openAutoWindows(targetActor, { event: 'hit', tags: contexts.attackTags })) contexts = contextsOf();
    const { card, retargeted, stageA, attackTags, defenseContext } = contexts;
    const { damageBuckets } = damageBucketsFor({ parts: stageA.parts, slotMode: factors.slotMode, typedDamage, damageType, rawDamage });
    const types = typeEntriesFor(targetActor, { damageBuckets, factors, defenseContext, final });
    const capLine = factors.slotMode || final ? null : applySpellBaseCap(targetActor, types.entries, defenseContext, spellBase);
    const takenLine = factors.slotMode ? null : addDamageTaken(types.entries, types.damageTaken);
    const { dr, antiPiercingDr, interruptDr } = totalDrFor(targetActor, { ignoreDR, slotMode: factors.slotMode, extraDr, conditionalDr: types.conditionalDr, conditionalDrFactor: types.conditionalDrFactor, final });
    const { typeBreakdown, totalAdjustedRaw, rawTotal } = spendDr(types.entries, dr);

    const isImmune = types.anyImmune && totalAdjustedRaw === 0;
    // HP per damage bar (determined by CON modifier: 1 bar = CON mod HP)
    const hpPerBar = COGCombatMetrics.getHpPerBar(targetActor);
    // "Double Con Mod to Health Bars" (p. 165): a slot holds that many times its HP, so the damage reaching the bar shrinks
    const reachingBar = factors.slotMode ? totalAdjustedRaw : Math.floor(totalAdjustedRaw / types.healthBar.factor);
    const pools = spendHpPools(targetActor, { damageAfterDR: reachingBar, typeBreakdown, slotMode: factors.slotMode, slotsToLose: factors.slotsToLose, hpPerBar, attackTags, healthFactor: types.healthBar.factor });
    // Slot loss: the raw figure is the HP the lost slots hold (the pools pass computes it)
    const adjustedRaw = factors.slotMode ? pools.damageAfterDR : rawTotal;
    const { actorUpdates, after } = hpPoolUpdates(targetActor, pools, before);
    // A crawler or mercenary put at 0 is Dying, not dead: the kill is credited at the death (D9), to this hit
    const deferred = pools.isLethal && zeroHealthOutcome(targetActor) === ZERO_HEALTH.DYING;
    const lethalNow = pools.isLethal && !deferred;
    const per = perTargetRecord({
      stageA, card, retargeted, factors, isCrit, typeBreakdown, dr, ignoreDR: ignoreDR || final, antiPiercingDr, interruptDr, extraDrLabel, evade, amazing,
      floorImmune: types.floorImmune, amazingImmune: types.amazingImmune, damageBuckets, healthBar: types.healthBar
    });
    if (capLine) per.lines.push(capLine);
    if (takenLine) per.lines.push(takenLine);
    // A slot-loss application, a retaliation's own damage (`noTriggers`) and a hit with no other attacker earn no offers (no chain),
    // and a hit that cost no slot earns no reflection (D4, Q164). A retaliation needs only the touch, whatever it cost.
    // The undo record keeps the matching rows and the slots lost: the GM re-derives what an offer may do from it (3.56a).
    const quiet = factors.slotMode || noTriggers || !attackerActor || attackerActor === targetActor;
    const reflectRows = quiet ? [] : collectDamageReflections(targetActor, defenseContext);
    const reflections = earnedReflections(reflectRows, pools.slotsLost);
    const reflect = reflections.length ? { rows: reflectRows, slotsLost: pools.slotsLost, used: [] } : null;
    // A fully Evaded attack did not land (the trigger is the touch), so it earns no retaliation.
    const retaliations = quiet || factors.evadeMult === 0 ? [] : collectDamageRetaliations(targetActor, defenseContext);
    const retaliate = retaliations.length ? { rows: retaliations, used: [] } : null;
    // 10.99m (D7.4): which trigger events this application may fire on the target (`hit`, `bars`), judged once and stored
    const bar = { hpPerBar, hpMax: Number(targetActor.system?.attributes?.hp?.max) || 0, topSlotAdd: topSlotAddOf(targetActor) };
    const damageTriggerEvents = damageTriggerEventsOf({
      selfHit: !attackerActor || attackerActor === targetActor, slotMode: Boolean(factors.slotMode), noTriggers: Boolean(noTriggers),
      evaded: factors.evadeMult === 0, inCombat: Boolean(activeCombatFor(targetActor)), beforeHp: before.hp, afterHp: after.hp, bar
    });
    const record = (extra) => undoRecordOf({ appId, messageId, attackerActor, attackName, actualDamage: pools.actualDamage, per, before, after, reflect, retaliate, damageTriggerEvents, ...extra });
    // The death can come inside the update (Con Mod 0), so the record the credit reads is stored first
    if (deferred) await recordUndo(targetActor, record({ killTrophy: null }));
    // A Dying actor who takes damage loses a round of the countdown instead (R5; Question 3037)
    const wasDying = isDying(targetActor);
    const lethalDebuffs = deferred && resolveLethal ? await resolveLethal({ typeBreakdown, typedDamage: damageBuckets }) : [];
    const downing = deferred
      ? { attackerUuid: attackerActor?.uuid ?? null, applicationId: appId, attackTags: [...attackTags], combatId: combat?.id ?? '', ...(lethalDebuffs.length ? { lethalDebuffs, attackName } : {}) }
      : null;
    await targetActor.update(actorUpdates, { cogDamageHandled: true, ...(downing ? { cogDowning: downing } : {}) });
    const shieldLine = await endShieldSource(targetActor, before, pools);
    if (shieldLine) per.lines.push(shieldLine);
    per.lines.push(...await endOnSlotLoss(targetActor, pools));
    const ticks = dyingHitTicks({ slotMode: factors.slotMode, damage: totalAdjustedRaw, pools });
    const dying = wasDying && ticks ? await tickDying(targetActor, { cause: 'hit', applicationId: appId }) : null;
    // A hit that cost HP or slots counts against the target's open `hit` windows.
    if (pools.actualDamage > 0 || pools.slotsLost > 0) await spendActivationUses(targetActor, [], { event: 'hit', tags: attackTags });

    const killTrophy = await creditKill(targetActor, attackerActor, { isLethal: lethalNow, appId, attackTags, combat });
    const loggedMetrics = await recordDamageMetrics({ combat, attackerActor, targetActor, adjustedRaw, dr, actualDamage: pools.actualDamage, attackName, attackType, appId, lethal: lethalNow });
    if (!deferred) {
      await recordUndo(targetActor, record({ killTrophy, lethal: lethalNow, dyingTicked: Boolean(dying), killContext: killContextFor(lethalNow, targetActor, attackerActor, attackTags) }));
    }
    // The kill's Popularity and event triggers can ask the GM a Rule Break; a caller with no one to answer passes `interactive: false`
    const killOptions = interactive ? {} : { interactive: false };
    await awardKillPopularity(targetActor, attackerActor, { isLethal: lethalNow, appId, attackTags, combat, options: killOptions });
    await fireKillTriggers(targetActor, attackerActor, { isLethal: lethalNow, appId, attackTags, combat, options: killOptions });
    await onLethalDamage(targetActor, { isLethal: pools.isLethal, appId });
    // A form row set to a share of Health tells the GM when this hit reaches it
    await postHealthCue(targetActor, { before: before.hp, after: after.hp, appId });
    await noticePatronDeath(targetActor, attackerActor, { isLethal: lethalNow });
    // 10.99m (D7.4): the target's own `hit` and `bars` rows (a Contingency)
    await fireDamageTriggers(targetActor, { appId, events: damageTriggerEvents, beforeHp: before.hp, afterHp: after.hp, bar, attackerActor, defenseContext, combat, options: killOptions });
    return damageResult({
      appId, targetActor, adjustedRaw, dr, pools, hpPerBar, reflections, retaliations, damageType, damageBuckets, typeBreakdown,
      isImmune, isResistant: types.anyResistant, loggedMetrics, stageA, per, dying, lethalNow
    });
  }
};
