/**
 * Interrupts in combat: an out-of-turn action (Evade, Taunt, Catcher, Heal, Intervene, or an item's) that spends one
 * of the combatant's Actions unless it is free, posts a card, and may move a declared mob attack onto the interrupter.
 */

import { resolveInterception, renderInterceptionHtml, interruptCardHtml, findActorToken } from '../../utils/combat/interrupts.mjs';
import { recordInterceptionOnDeclaration } from '../combat-declarations.mjs';
import { findCombatant, combatantActor } from './combatants.mjs';
import { spendActivationUses } from '../actor/buff-activation.mjs';
import { gateUseInterrupt } from '../actor/cooldown-gate.mjs';
import { COG_ACTION_TYPES, hasEvadeAction } from './action-ledger.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';

/**
 * Record the Action an interrupt costs (nothing for a free one). Shared by `triggerInterrupt` and the assist
 * buttons (E7.9). Over budget is recorded as a Rule Break by `recordCombatantAction`; the ledger asks first (`declined: true` when refused).
 * @param {object} combat
 * @param {Combatant|string} combatantOrId
 * @param {object} interrupt an entry of `getAvailableInterrupts` (or the same shape)
 * @param {{ note?: string|null, type?: string|null, round?: number|null, ruleBreak?: boolean, interactive?: boolean }} [opts]
 * @returns {Promise<object>} `recordCombatantAction`'s result (`success: false` when no GM can record it), plus `isFree`
 */
export async function recordInterruptAction(combat, combatantOrId, interrupt = {}, { note = null, type = null, round = null, ruleBreak, interactive } = {}) {
  const c = findCombatant(combat, combatantOrId);
  if (!c) throw new Error(`Combatant ${typeof combatantOrId === 'string' ? combatantOrId : combatantOrId?.id} not found in this combat.`);
  const targetRound = Number(round) || (combat.round || 1);
  const isFree = Boolean(interrupt?.isFree || interrupt?.actionCost === 0);
  if (isFree) return { success: true, isFree: true, actions: combat.getCombatantActions(c, targetRound), round: targetRound };
  const res = await combat.recordCombatantAction(c, {
    type: type || (interrupt.type === 'action' ? interrupt.id : (interrupt.type || 'other')),
    label: interrupt.name,
    category: interrupt.category || 'defensive',
    isAttack: Boolean(interrupt.item?.system?.isAttack),
    isInterrupt: true,
    note: note || `Interrupt (${interrupt.triggerLabel || 'Out-of-turn'})`
  }, { round: targetRound, ruleBreak, interactive });
  return { ...res, isFree: false };
}

/**
 * Execute an Interrupt for a combatant.
 * Handles:
 * - Discovery of the interrupt (built-in or item-based or custom data object)
 * - Deducting an action slot from the combatant's budget (unless free interrupt)
 * - Creating an Interrupt Chat Card
 * - Applying any relevant effects (e.g. Evade stance flag)
 *
 * @param {object} combat
 * @param {Combatant|string} combatantOrId
 * @param {string|object} interruptOrId - Interrupt ID ('evade', 'taunt', 'item:xxx', or item ID) or interrupt data object
 * @param {object} [options={}]
 * @param {string} [options.targetName='']
 * @param {Actor} [options.targetActor=null]
 * @param {number|null} [options.round=null]
 * @param {boolean} [options.ruleBreak] the caller already confirmed the Rule Break
 * @param {boolean} [options.catchRecord] a Catcher click: record the interception as a catch (10.72)
 * @returns {Promise<object>} `{ success: false, declined: true }` when the user declines an over-budget Action
 */
export async function triggerInterrupt(combat, combatantOrId, interruptOrId, options = {}) {
  const id = typeof combatantOrId === 'string' ? combatantOrId : combatantOrId?.id;
  const c = (combat.combatants || []).find(con => con.id === id);
  if (!c) throw new Error(`Combatant ${id} not found in this combat.`);

  const actor = combatantActor(c);
  if (!actor) throw new Error(`Actor for combatant ${c.name} not found.`);

  const targetRound = Number(options.round) || (combat.round || 1);
  const actions = combat.getCombatantActions(c, targetRound);

  // Resolve interrupt definition
  let interrupt;
  if (typeof interruptOrId === 'object' && interruptOrId !== null) {
    interrupt = interruptOrId;
  } else {
    const intId = String(interruptOrId).trim();
    const available = typeof actor.getAvailableInterrupts === 'function' ? actor.getAvailableInterrupts({ actionsSpent: actions.spent, actionsMax: actions.max }) : [];
    interrupt = available.find(i => i.id === intId || i.itemId === intId || (i.item && (i.item.id === intId || i.item._id === intId))) || null;

    if (!interrupt) {
      const actDef = COG_ACTION_TYPES[intId];
      if (actDef) {
        interrupt = {
          id: intId,
          name: actDef.label,
          type: 'action',
          category: actDef.category || 'defensive',
          icon: actDef.icon || 'fa-solid fa-bolt',
          isFree: false,
          actionCost: 1,
          costDesc: '1 Action',
          trigger: 'any',
          triggerLabel: 'Anytime',
          description: actDef.desc || ''
        };
      } else {
        interrupt = {
          id: intId,
          name: intId,
          type: 'action',
          category: 'defensive',
          icon: 'fa-solid fa-bolt',
          isFree: false,
          actionCost: 1,
          costDesc: '1 Action',
          trigger: 'any',
          triggerLabel: 'Anytime',
          description: ''
        };
      }
    }
  }

  // The cooldown of a use a grant row gives (`skill_use`): a spent one asks a Rule Break, declined spends nothing
  const useGate = await gateUseInterrupt(actor, interrupt, options);
  if (!useGate.proceed) return { success: false, declined: true, reason: 'cooldown' };

  // One Evade Action covers the round (9.17): a covered crawler pressing Evade again pays nothing.
  const isFree = Boolean(interrupt.isFree || interrupt.actionCost === 0 || (interrupt.id === 'evade' && hasEvadeAction(combat, c, targetRound)));

  // If not free, record action slot
  let updatedActions = actions;
  if (!isFree) {
    const recordRes = await combat.recordInterruptAction(c, interrupt, { round: targetRound, ruleBreak: options.ruleBreak });
    if (recordRes?.declined) return { success: false, declined: true, reason: recordRes.reason };
    if (recordRes && recordRes.success) {
      updatedActions = recordRes.actions;
    }
  }

  // An interrupt that is one of the actor's items counts as a use of it for an open activation window.
  if (interrupt.item) await spendActivationUses(actor, [interrupt.item]);
  // A Skill used as an interrupt (Taunt, Catcher) is a use of it: marked for the next advancement check.
  if (interrupt.item?.type === 'skill') await actor.markSkillUsed?.(interrupt.item, { reason: 'interrupt' });
  // A healing potion is taken now, so its healing lands before the attack's damage is applied (9.8).
  await interrupt.item?.useAsInterrupt?.(resolveActorByUuid(options.attackContext?.defenderUuid));

  // What the interrupt does to the attack that triggered it (redirect / intercept)
  const resolved = resolveInterception({ interrupter: actor, interrupt, attackContext: options.attackContext });
  // A Catcher's catch is recorded as one (`catchRecord`, set by the click), with whom it was caught from.
  const interception = resolved && options.catchRecord === true && resolved.mode === 'intercept'
    ? { ...resolved, caught: true, fromActorUuid: options.attackContext?.defenderUuid ?? null }
    : resolved;
  const interceptionHtml = renderInterceptionHtml(interception, {
    interrupterUuid: actor.uuid,
    interrupterTokenId: findActorToken(actor, { combatant: c })?.id ?? c.tokenId ?? ''
  });
  // Post Interrupt Chat Message (before the declaration write: a player's write is relayed to the GM, who accepts it only
  // on the strength of this card, 11.13)
  if (globalThis.ChatMessage?.create) {
    const content = interruptCardHtml(
      interrupt, c.name, options.targetName, isFree, `SPENT 1 ACTION (${updatedActions.spent}/${updatedActions.max})`, interceptionHtml
    );

    await globalThis.ChatMessage.create(withFlags({
      speaker: globalThis.ChatMessage.getSpeaker?.({ actor }) || { alias: c.name },
      content
    }, {
      isInterrupt: true,
      interruptId: interrupt.id,
      isFree,
      combatantId: c.id,
      actorId: actor.id,
      round: targetRound,
      ...(options.ruleBreak === true ? { ruleBreak: true } : {}),
      ...(interception ? { interception } : {})
    }));
  }
  // A Taunt or Catcher on a declared mob attack moves the attack to the interrupter (3.18).
  await recordInterceptionOnDeclaration(interception, options.attackContext);

  return {
    success: true,
    combatant: c,
    actor,
    interrupt,
    isFree,
    actions: updatedActions,
    round: targetRound,
    interception
  };
}
