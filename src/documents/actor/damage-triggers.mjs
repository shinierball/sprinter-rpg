/**
 * The trigger events a damage application fires on its target (10.99m, D7.3, D7.4): `hit` (hit by another actor in a running combat)
 * and `bars` (the standing Health Bar slots dropping to a row's `atBars` or fewer). Called once, at the end of
 * `COGDamage.applyDamageToTarget`, after the target is written, with the events the pipeline judged eligible and wrote on the undo
 * record (`damageTriggerEventsOf`).
 */
import { fireEventTriggers } from './event-triggers.mjs';

/**
 * @param {Actor} target the one hit
 * @param {object} p
 * @param {string} p.appId the application id (the once-per-event mark and the relay's proof)
 * @param {Array<'hit'|'bars'>} p.events the events the pipeline judged eligible, in order
 * @param {number} p.beforeHp Health before the application
 * @param {number} p.afterHp Health after it
 * @param {{ hpPerBar: number, hpMax: number, topSlotAdd: number }} p.bar the target's slot layout
 * @param {Actor|null} p.attackerActor
 * @param {object} p.defenseContext the application's defence context (the target as `self.*`, the attacker as `attacker.*`)
 * @param {Combat|null} [p.combat]
 * @param {{ interactive?: boolean }} [p.options] who may be asked (the bridge passes `interactive: false`); nothing else of the hit
 * @returns {Promise<Array<object>>} one `fireEventTriggers` result per event fired
 */
export async function fireDamageTriggers(target, { appId, events, beforeHp, afterHp, bar, attackerActor = null, defenseContext, combat = null, options = {} }) {
  if (!target || !Array.isArray(events) || events.length === 0 || !defenseContext?.tags) return [];
  const damage = { applicationId: appId, attackerUuid: attackerActor && attackerActor !== target ? (attackerActor.uuid ?? '') : '', beforeHp, afterHp, bar };
  const context = { ...defenseContext, damage };
  const application = { victimUuid: target.uuid, applicationId: appId };
  const run = options?.interactive === false ? { interactive: false } : {};
  const results = [];
  // `hit` first, then `bars`, both judged on the HP this application left (a `hit` heal does not stop the same hit's `bars`)
  for (const event of events) {
    results.push(await fireEventTriggers(target, event, { context, combatId: combat?.id ?? '', application, options: run }));
  }
  return results;
}
