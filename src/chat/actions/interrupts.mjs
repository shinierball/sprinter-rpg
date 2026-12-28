/**
 * Interrupt chat buttons: trigger an interrupt, retarget the interrupter.
 */
import { findActorToken } from '../../utils/combat/interrupts.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { foldsFloorIntoBase } from '../../utils/floor/mob-floor.mjs';
import { attackCardOf, attackerIdOf, cardCombatIdOf, targetResultsOf } from '../../utils/combat/card-flags.mjs';
import { findEvadeFor } from '../../utils/attack/evade-link.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { catchGate, catchRoute, CATCH_ASK, CATCH_GATE } from '../../utils/combat/catcher.mjs';
import { combatOfDeclaration } from '../../documents/combat-declarations.mjs';
import { isTrustedEvade } from '../../documents/actor/evade-aftermath.mjs';
import { sanitizeNaturals } from '../../documents/session/roll-outcomes.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { mobAttackText, TARGET_VIA } from '../../utils/combat/declared-attacks.mjs';
import { canEditCombatantActions } from '../../documents/combat/combatants.mjs';

/** May this user press the button for this interrupter? The combatant's owner or the GM; with no combatant, the actor's owner. */
function mayTriggerFor(combatant, interrupter, user = globalThis.game?.user) {
  if (combatant) return canEditCombatantActions(combatant, user);
  if (!user || user.isGM) return true;
  return Boolean(interrupter?.testUserPermission?.(user, 'OWNER'));
}

/**
 * A Catcher click on a hit that has not got through yet. The pure `catchRoute`
 * says what to ask; a declined ask stops the click. Only an intercept-mode interrupt on an attack card is routed.
 * @returns {Promise<{ proceed: boolean, catchRecord: boolean }>} `catchRecord`: the card records a catch (`caught`, `fromActorUuid`)
 */
async function routeCatch(interrupter, interruptId, attackContext, message) {
  const none = { proceed: true, catchRecord: false };
  if (!attackContext?.attackMessageId || !attackContext.defenderUuid) return none;
  const interrupt = (typeof interrupter?.getAvailableInterrupts === 'function' ? interrupter.getAvailableInterrupts() : [])
    .find(i => i?.id === interruptId || i?.itemId === interruptId);
  if (interrupt?.interceptMode !== TARGET_VIA.INTERCEPT) return none;
  const id = attackContext.attackMessageId;
  const declaration = combatOfDeclaration(id, cardCombatIdOf(message))?.getDeclaredAttack?.(id) ?? null;
  const gate = declaration
    ? catchGate(declaration, { uuid: attackContext.defenderUuid, actorId: attackContext.defenderId, tokenId: attackContext.defenderTokenId })
    : null;
  // Without a declaration only a crawler's Opposed row (core p. 87) waits for an Evade; any other row is already a hit.
  const rows = targetResultsOf(message);
  const pvp = !declaration && Array.isArray(rows) && rows.some(r => r?.pvp === true && r.actorId === attackContext.defenderId);
  // A mob's auto-hit card that was never declared (no started combat, no GM) is gated like a declared one, reading the Evade from the log.
  const autoHit = !declaration && attackContext.isAutoHit === true;
  const evade = pvp || autoHit ? findEvadeFor(game.messages, { attackMessageId: id, targetUuid: attackContext.defenderUuid, isTrusted: isTrustedEvade }) : null;
  const { ask, ruleBreak } = catchRoute({ declared: Boolean(declaration), gate, evade, pvp, autoHit });
  const name = attackContext.defenderName;
  if (ask === CATCH_ASK.NO_EVADE) {
    const yes = await foundry.applications.api.DialogV2.confirm({
      window: { title: mobAttackText('COG.MobAttack.CatchNoEvadeTitle') },
      content: `<p>${escapeAttr(mobAttackText('COG.MobAttack.CatchNoEvade', { name }))}</p>`,
      modal: true
    });
    return { proceed: yes === true, catchRecord: true };
  }
  if (ask) {
    const verdict = await confirmRuleBreak({
      title: mobAttackText('COG.MobAttack.RuleBreakTitle'),
      message: mobAttackText(ask === CATCH_ASK.EARLY ? 'COG.MobAttack.CatchEarly' : 'COG.MobAttack.CatchEvaded', { name })
    });
    if (!verdict.confirmed) return { proceed: false, catchRecord: false };
    attackContext.ruleBreak = ruleBreak;
  }
  // A closed gate (resolved, taunted away, caught already) catches nothing: the card posts, but it claims no catch.
  return { proceed: true, catchRecord: gate !== CATCH_GATE.CLOSED };
}

/**
 * What a mob's auto-hit card adds to an interrupt's attack context (3.18): the attack message the interrupt answers and
 * its fixed Evade DC, read from the card's own flags. Empty for any other card.
 * @param {object} message the attack card
 * @returns {object}
 */
export function autoHitContextOf(message) {
  const f = attackCardOf(message);
  // Any attack card, not only a mob's auto-hit, says whether it is an Area Attack (3.47a F4).
  if (f?.isAutoHit !== true) return f?.isAttackRoll === true && f.isArea === true ? { isArea: true } : {};
  const dc = Number(f.effectiveEvadeDC ?? f.targetDC);
  return {
    isAutoHit: true,
    attackMessageId: typeof message.id === 'string' && message.id ? message.id : null,
    targetDC: Number.isFinite(dc) ? dc : null,
    isArea: f.isArea === true,
    attackerName: typeof f.attackerName === 'string' ? f.attackerName : '',
    // The mob's Floor is folded on its own card (the attacker, not the interrupter), so the redirected Evade's lines match.
    ...(foldsFloorIntoBase(game.actors?.get?.(attackerIdOf(message))) ? { foldFloor: true } : {})
  };
}

/**
 * The attack context an offer button hands the interrupt it triggers: who attacked, the roll, the defender it is for and the
 * attack message (the click handler and the GM's last call build it the same way).
 * @param {Record<string, string>} dataset the offer button's `dataset`
 * @param {object} message the attack card the offer sits on
 * @returns {object|null} null when the offer carries no roll (an offer from a card with no attack total)
 */
export function offerAttackContext(dataset, message) {
  const attackTotalRaw = dataset?.attackTotal;
  return (attackTotalRaw !== undefined && attackTotalRaw !== '' && dataset?.defenderId)
    ? {
      attackerUuid: dataset.attackerUuid,
      defenderId: dataset.defenderId,
      defenderUuid: dataset.defenderUuid || null,
      defenderTokenId: dataset.defenderTokenId || null,
      defenderName: dataset.targetName || '',
      attackTotal: Number(attackTotalRaw),
      floor: Number(dataset.floor),
      d20Face: Number(dataset.d20) || null,
      ...(dataset.critFailMax || dataset.critHitMin ? { naturals: sanitizeNaturals({ failMax: dataset.critFailMax, hitMin: dataset.critHitMin }) } : {}),
      // Every attack card, not only a mob's auto-hit: the interrupt's effect on this one attack is looked up by it.
      attackMessageId: typeof message?.id === 'string' && message.id ? message.id : null,
      ...autoHitContextOf(message)
    }
    : null;
}

/**
 * "Trigger Interrupt" from a chat card interrupt prompt.
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function handleTriggerInterrupt(event, button, message) {
  const actorUuid = button.dataset?.actorUuid;
  const combatantId = button.dataset?.combatantId;
  const interruptId = button.dataset?.interruptId;
  const targetName = button.dataset?.targetName || '';
  const attackContext = offerAttackContext(button.dataset, message);

  const combat = game.combat;
  const combatant = combatantId && combat?.combatants
    ? Array.from(combat.combatants).find(c => c?.id === combatantId) ?? null
    : null;
  const interrupter = combatant?.actor ?? resolveActorByUuid(actorUuid);
  if (!mayTriggerFor(combatant, interrupter)) {
    ui.notifications?.warn?.('Sprinter RPG | Only the owner of this combatant, or the GM, can trigger its interrupt.');
    return;
  }
  const route = await routeCatch(interrupter, interruptId, attackContext, message);
  if (!route.proceed) return;
  const catchRecord = route.catchRecord;
  // A card button the interrupter cannot afford (no Action left, not enough mana) asks for a Rule Break first.
  let unaffordable = false;
  if (button.dataset?.canUse === 'false') {
    const reason = button.dataset.reason || 'This interrupt is not currently available';
    const verdict = await confirmRuleBreak({ title: 'Interrupt Not Available', message: `${reason}. Trigger it anyway as a Rule Break?`, reason });
    if (!verdict.confirmed) return;
    unaffordable = true;
  }
  const ruleBreak = (attackContext?.ruleBreak === true || unaffordable) ? { ruleBreak: true } : {};
  const record = catchRecord ? { catchRecord: true } : {};

  button.disabled = true;
  button.style.opacity = '0.5';

  try {
    if (combatantId && combat && typeof combat.triggerInterrupt === 'function') {
      await combat.triggerInterrupt(combatantId, interruptId, { targetName, attackContext, ...ruleBreak, ...record });
    } else if (actorUuid) {
      const actor = resolveActorByUuid(actorUuid);
      if (actor && typeof actor.triggerInterrupt === 'function') {
        await actor.triggerInterrupt(interruptId, { targetName, attackContext, ...ruleBreak, ...record });
      }
    }
  } catch (err) {
    console.error('Sprinter RPG | Error executing interrupt:', err);
    button.disabled = false;
    button.style.opacity = '1';
    ui.notifications?.error?.(`Sprinter RPG | Failed to execute interrupt: ${err.message}`);
  }
}

/**
 * "Take the hit" on an attack card: the ally declares no Evade, which opens the Catcher's offer. The GM, or an owner of the defender, may press it.
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function handleTakeHit(event, button, message) {
  const defender = resolveActorByUuid(button.dataset?.defenderUuid);
  if (!mayTriggerFor(null, defender)) {
    ui.notifications?.warn?.('Sprinter RPG | Only the owner of this crawler, or the GM, can take the hit.');
    return null;
  }
  const combat = combatOfDeclaration(message?.id, cardCombatIdOf(message));
  if (!combat) return null;
  const done = await combat.recordTookHit({
    declarationId: message.id,
    uuid: button.dataset.defenderUuid || null,
    actorId: button.dataset.defenderId || null,
    tokenId: button.dataset.defenderTokenId || null
  });
  if (done) button.disabled = true;
  return done;
}

/**
 * "Target <interrupter>" button on an interception card: retarget the interrupter's token.
 * @param {Event} event
 * @param {HTMLElement} button
 * @param {ChatMessage} message
 */
export async function handleRetargetInterrupter(event, button, message) {
  const actorUuid = button.dataset?.actorUuid;
  const tokenId = button.dataset?.tokenId || null;
  const actor = resolveActorByUuid(actorUuid);
  const token = findActorToken(actor, { tokenId });
  if (token && typeof token.setTarget === 'function') {
    token.setTarget(true, { releaseOthers: true, groupSelection: false });
  } else {
    ui.notifications?.warn?.(`Sprinter RPG | ${actor?.name || 'Interrupter'} has no token on this scene.`);
  }
}
