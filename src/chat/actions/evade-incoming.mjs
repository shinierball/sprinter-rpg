/**
 * "Evade all": one Evade Check per declared attack aimed at a crawler, each through the attack card's own Roll Evade
 * (`handleRollEvade`), so the Difficulty, the free Evade, Rule Breaks, range, the cannot-take-Actions ask and the
 * once-a-round Evade Action all stay in that one handler.
 */
import { handleRollEvade } from './roll-evade.mjs';
import { messageActionButtons } from '../chat-relay.mjs';
import { combatOfDeclaration } from '../../documents/combat-declarations.mjs';
import { incomingAttacksView } from '../../documents/combat/incoming-attacks.mjs';
import { actionHudText } from '../../utils/ui/action-hud-text.mjs';

const EVADE_BUTTON = 'crawlerRollEvade';

/** The GM, or an owner of the actor: the handler would fall back to the user's own crawler for anyone else. */
function mayEvadeFor(actor) {
  const user = globalThis.game?.user;
  return Boolean(user) && (user.isGM === true || actor?.testUserPermission?.(user, 'OWNER') === true);
}

/**
 * One Evade Check against one declared attack, through the attack card's own Roll Evade button.
 * @param {Actor} actor the crawler who evades
 * @param {string} declarationId the attack message id
 * @returns {Promise<ChatMessage|null>} the Evade message; null when refused, absent or declined
 */
export async function evadeDeclared(actor, declarationId) {
  if (!actor || !mayEvadeFor(actor)) return null;
  if (!combatOfDeclaration(declarationId)) return null;
  const card = globalThis.game?.messages?.get?.(declarationId) ?? null;
  const button = card ? messageActionButtons(card, EVADE_BUTTON)[0] : null;
  if (!button) {
    globalThis.ui?.notifications?.info(actionHudText('COG.ActionHud.NoEvadeOnCard'));
    return null;
  }
  button.dataset.evaderUuid = actor.uuid;
  button.dataset.attackMessageId = declarationId;
  return (await handleRollEvade(null, button, card)) ?? null;
}

/**
 * "Evade all": a Check against every attack the view lists as rollable, oldest first. It stops at the first Check that
 * returns nothing (the user declined a confirm), since the same confirm would be asked again.
 * @param {Actor} actor
 * @param {{ tokenId?: string|null }} [opts]
 * @returns {Promise<{ rolled: ChatMessage[], count: number, stopped: boolean }>}
 */
export async function evadeIncoming(actor, { tokenId = null } = {}) {
  const view = mayEvadeFor(actor) ? incomingAttacksView(actor, { tokenId }) : null;
  const ids = view?.eligibleIds ?? [];
  const rolled = [];
  let stopped = false;
  for (const id of ids) {
    const message = await evadeDeclared(actor, id);
    if (!message) { stopped = true; break; }
    rolled.push(message);
  }
  if (stopped) globalThis.ui?.notifications?.info(actionHudText('COG.ActionHud.EvadeAllStopped', { done: rolled.length, count: ids.length }));
  return { rolled, count: ids.length, stopped };
}
