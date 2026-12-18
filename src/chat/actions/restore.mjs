/**
 * Restoration chat buttons: healing, mana, heal over time.
 */
import { getHpPerBar } from '../../documents/combat-metrics.mjs';
import { restoredValue } from '../../utils/damage/resource-restore.mjs';
import { restoredHealth } from '../../utils/damage/slot-math.mjs';
import { applyCardEffect, registerChatApplier } from '../chat-relay.mjs';
import { resolveTargetActors } from './targets.mjs';
import { confirmHealing, settleHealed } from '../../documents/actor/healing.mjs';
import { readCheckRecord, effectiveCheck } from '../../utils/roll/check-assists.mjs';
import { degreeRank, COG_ROLL_OUTCOMES } from '../../documents/session/roll-outcomes.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';

const base = (target) => ({ targetUuid: target.uuid, targetName: target.name });

export function parseApplyHealing(button) {
  return {
    targetUuid: button.dataset?.targetUuid,
    bars: Number(button.dataset?.bars) || 0,
    flatHealing: Number(button.dataset?.healing) || 0,
    full: button.dataset?.full === 'true',
    perDegree: Number(button.dataset?.perDegree) || 0,
    checkGated: button.dataset?.checkGated === 'true'
  };
}

/** Critical Hit is the highest degree: two above a Standard Success. */
const MAX_DEGREES_ABOVE_STANDARD = 2;

/** The clicker's graded result (`gradedHealing`), as the GM relay receives it: whole slots and whether it was a Rule Break. */
function sanitizeHealChoice(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const bars = Math.trunc(Number(raw.bars));
  return Number.isFinite(bars) && bars >= 0 ? { bars, ruleBreak: raw.ruleBreak === true } : null;
}

export async function applyHealingTo(targetActor, rawParams, ctx = {}) {
  // A check-gated heal restores what the clicker's graded click chose, never more than a Critical Hit earns
  const params = ctx.choice && rawParams.checkGated
    ? { ...rawParams, bars: Math.min(ctx.choice.bars, rawParams.bars + MAX_DEGREES_ABOVE_STANDARD * rawParams.perDegree), ruleBreak: ctx.choice.ruleBreak }
    : rawParams;
  const hpPerBar = getHpPerBar(targetActor);
  const currentHp = Number(targetActor.system?.attributes?.hp?.value ?? targetActor.system?.attributes?.hp?.max ?? 0);
  const maxHp = Number(targetActor.system?.attributes?.hp?.max) || (10 * hpPerBar);
  // `full` heals to this target's own maximum (a pet's bar is not the caster's)
  const healAmt = params.full ? Math.max(0, maxHp - currentHp) : params.bars > 0 ? (params.bars * hpPerBar) : params.flatHealing;
  const newHp = restoredHealth(targetActor, currentHp, healAmt, maxHp);
  const gate = await confirmHealing(targetActor);
  if (!gate.proceed) return { ...base(targetActor), actualHealed: 0, newHp: currentHp, maxHp, blocked: true };
  const actualHealed = Math.max(0, newHp - currentHp);

  await targetActor.update({ 'system.attributes.hp.value': newHp });
  await settleHealed(targetActor, { before: currentHp, after: newHp });
  return { ...base(targetActor), actualHealed, newHp, maxHp, ruleBreak: gate.ruleBreak || params.ruleBreak === true };
}

export function parseApplyMana(button) {
  return {
    targetUuid: button.dataset?.targetUuid,
    manaAmount: Number(button.dataset?.mana) || 0,
    targetManaVal: Number(button.dataset?.newMana) || 0
  };
}

export async function applyManaTo(targetActor, params) {
  if (!targetActor.system?.attributes?.mana) return { ...base(targetActor), skipped: true };
  const cur = Number(targetActor.system.attributes.mana.value) || 0;
  const max = Number(targetActor.system.attributes.mana.max) || 10;
  // A target value is an absolute Mana total: restoring toward it closes the gap and never takes Mana away.
  const updated = params.targetManaVal
    ? restoredValue(cur, params.targetManaVal - cur, max)
    : restoredValue(cur, params.manaAmount, max);
  await targetActor.update({ 'system.attributes.mana.value': updated });
  return { ...base(targetActor), newMana: updated };
}

function parseApplyHoT(button) {
  return {
    targetUuid: button.dataset?.targetUuid,
    name: button.dataset?.name || 'Regeneration',
    healBars: Number(button.dataset?.bars) || 1,
    rounds: Number(button.dataset?.rounds) || 3
  };
}

async function applyHoTTo(targetActor, params) {
  if (typeof targetActor.applyHoT === 'function') {
    await targetActor.applyHoT({ name: params.name, healBars: params.healBars, rounds: params.rounds });
  }
  return base(targetActor);
}

registerChatApplier('crawlerApplyHealing', { parse: parseApplyHealing, apply: applyHealingTo, sanitizeChoice: sanitizeHealChoice });
registerChatApplier('crawlerApplyMana', { parse: parseApplyMana, apply: applyManaTo });

function parseApplyManaOverTime(button) {
  return {
    targetUuid: button.dataset?.targetUuid,
    name: button.dataset?.name || 'Mana over time',
    manaAmount: button.dataset?.mana || '0',
    rounds: Number(button.dataset?.rounds) || 0
  };
}

async function applyManaOverTimeTo(targetActor, params) {
  if (typeof targetActor.applyManaOverTime === 'function' && params.rounds > 0) {
    await targetActor.applyManaOverTime({ name: params.name, amount: params.manaAmount, rounds: params.rounds });
  }
  return base(targetActor);
}

registerChatApplier('crawlerApplyHoT', { parse: parseApplyHoT, apply: applyHoTTo });
registerChatApplier('crawlerApplyManaOverTime', { parse: parseApplyManaOverTime, apply: applyManaOverTimeTo });

/**
 * The slots a check-gated heal (a Skill's, `data-check-gated`) restores, by the check's degree now (the Difficulty may be set
 * after the roll): a success heals the rolled slots plus `perDegree` for each degree above a Standard Success; a Fail
 * heals them as a Rule Break once confirmed; a card with no Difficulty yet asks to heal as a Standard Success.
 * @returns {Promise<{ bars: number, ruleBreak: boolean }|null>} null when the click is declined
 */
async function gradedHealing(message, params) {
  const grade = gradeHealing(message, params);
  if (grade.state === 'success') return { bars: grade.bars, ruleBreak: false };
  if (grade.state === 'pending') {
    const ask = await confirmRuleBreak({ title: 'No Difficulty set', message: 'No Difficulty set on this card. Heal as a Standard Success?', reason: 'No Difficulty set on this card.' });
    return ask.confirmed ? { bars: params.bars, ruleBreak: false } : null;
  }
  const ask = await confirmRuleBreak({ message: 'The check failed. Heal anyway as a Rule Break?', reason: 'The check failed.' });
  return ask.confirmed ? { bars: params.bars, ruleBreak: true } : null;
}

/**
 * The card's check graded for a check-gated heal: `success` with the slots earned (rolled plus `perDegree` per degree above
 * a Standard Success), `pending` while no Difficulty is set, `fail` otherwise. Apply and the button label share this.
 * @param {ChatMessage} message
 * @param {{ bars: number, perDegree: number }} params
 * @returns {{ state: 'success'|'pending'|'fail', bars: number }}
 */
export function gradeHealing(message, params) {
  const check = effectiveCheck(readCheckRecord(message));
  const outcome = check && !check.pending ? check.outcome : COG_ROLL_OUTCOMES.PENDING;
  const standard = degreeRank(COG_ROLL_OUTCOMES.SUCCESS);
  const earned = degreeRank(outcome);
  if (earned >= standard) return { state: 'success', bars: params.bars + params.perDegree * (earned - standard) };
  return { state: outcome === COG_ROLL_OUTCOMES.PENDING ? 'pending' : 'fail', bars: params.bars };
}

/**
 * "Apply Healing" from a chat card (healing consumables, scratch-off outcomes).
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function handleApplyHealing(event, button, message) {
  const params = parseApplyHealing(button);
  const targetActors = resolveTargetActors(params.targetUuid);

  if (!targetActors.length) {
    ui.notifications?.warn('Sprinter RPG | No healing target found! Please select or target a token on the canvas.');
    return;
  }

  let choice;
  if (params.checkGated) {
    choice = await gradedHealing(message, params);
    if (!choice) return;
  }

  const { results } = await applyCardEffect('crawlerApplyHealing', { message, button, params, targets: targetActors, choice });
  if (!results.length) return;

  // A Fail the GM let heal anyway is the check's Rule Break; any other one is the target's "cannot be healed" gate.
  const why = choice?.ruleBreak ? 'the check failed' : 'cannot be healed';
  const summary = results.map(r => `${r.targetName}: +${r.actualHealed} HP (${r.newHp}/${r.maxHp})${r.ruleBreak ? ` [RULE BREAK: ${why}]` : ''}`).join(', ');
  ui.notifications?.info(`Sprinter RPG | Healing applied: ${summary}`);
}

/**
 * "Apply Mana" from a chat card.
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function handleApplyMana(event, button, message) {
  const params = parseApplyMana(button);
  const targetActors = resolveTargetActors(params.targetUuid);

  if (!targetActors.length) {
    ui.notifications?.warn('Sprinter RPG | No target found! Please select or target a token on the canvas.');
    return;
  }

  const { results } = await applyCardEffect('crawlerApplyMana', { message, button, params, targets: targetActors });
  if (!results.length) return;
  ui.notifications?.info(`Sprinter RPG | Restored mana for ${results.map(r => r.targetName).join(', ')}.`);
}

/**
 * "Apply HoT (Heal over Time)" from a chat card.
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function handleApplyHoT(event, button, message) {
  const params = parseApplyHoT(button);
  const targetActors = resolveTargetActors(params.targetUuid);

  if (!targetActors.length) {
    ui.notifications?.warn('Sprinter RPG | No target found! Please select or target a token on the canvas.');
    return;
  }

  const { results } = await applyCardEffect('crawlerApplyHoT', { message, button, params, targets: targetActors });
  if (!results.length) return;
  ui.notifications?.info(`Sprinter RPG | Applied ${params.name} (+${params.healBars} bars/round, ${params.rounds} rounds) to ${results.map(r => r.targetName).join(', ')}.`);
}

/**
 * "Apply Mana over time" from a chat card.
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function handleApplyManaOverTime(event, button, message) {
  const params = parseApplyManaOverTime(button);
  const targetActors = resolveTargetActors(params.targetUuid);

  if (!targetActors.length) {
    ui.notifications?.warn('Sprinter RPG | No target found! Please select or target a token on the canvas.');
    return;
  }

  const { results } = await applyCardEffect('crawlerApplyManaOverTime', { message, button, params, targets: targetActors });
  if (!results.length) return;
  ui.notifications?.info(`Sprinter RPG | Applied ${params.name} (${params.manaAmount} Mana/round, ${params.rounds} rounds) to ${results.map(r => r.targetName).join(', ')}.`);
}
