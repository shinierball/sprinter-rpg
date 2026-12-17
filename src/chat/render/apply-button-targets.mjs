/**
 * Per-client visibility of the buttons that apply a card's effect to whoever the user has targeted (else selected, else the
 * card's own recipient). When a player can change none of those actors the press could only answer "Only the GM can apply
 * this", so the button is hidden, and it comes back when the targets change (`src/hooks/apply-button-hooks.mjs`). With nobody
 * to apply to it stays: the press says to pick a target.
 */
import { canWriteTarget } from '../chat-relay.mjs';
import { resolveTargetActors } from '../actions/targets.mjs';
import { damageTargets } from '../actions/apply-damage.mjs';
import { conditionTargets } from '../actions/apply-condition.mjs';

const recipientTargets = (button) => resolveTargetActors(button.dataset.targetUuid);

/** Who each action's press would apply to, as its handler picks them. */
const TARGETS_OF = Object.freeze({
  crawlerApplyDamage: (button, message) => damageTargets(button, message).tokens.map((t) => t.actor).filter(Boolean),
  crawlerApplyCondition: conditionTargets,
  crawlerApplyHealing: recipientTargets,
  crawlerApplyHoT: recipientTargets,
  crawlerApplyMana: recipientTargets,
  crawlerApplyManaOverTime: recipientTargets,
  crawlerApplyBuff: recipientTargets,
  crawlerCleanseDebuff: recipientTargets,
  crawlerMendInjury: recipientTargets,
  crawlerCureDebuff: recipientTargets
});

const BUTTONS = Object.keys(TARGETS_OF).map((action) => `[data-action="${action}"]`).join(', ');

/** A spell card's Inflict buttons reach a target the player does not own through the spell relay. */
const RELAYED = '.cog-spell-condition-actions';

/** The buttons hidden here, with the display to give back. Never an attribute: the GM relay compares a button's with the stored card's. */
const hiddenHere = new WeakMap();

function appliesToNobody(button, message) {
  if (button.closest(RELAYED)) return false;
  const targets = TARGETS_OF[button.dataset.action](button, message);
  return targets.length > 0 && !targets.some((actor) => canWriteTarget(actor));
}

/**
 * Hide or bring back a card's apply buttons for the user's current targets.
 * @param {HTMLElement} root the rendered message element
 * @param {ChatMessage} message
 */
export function refreshApplyButtons(root, message) {
  if (!root?.querySelectorAll || globalThis.game?.user?.isGM) return;
  for (const button of root.querySelectorAll(BUTTONS)) {
    const hide = appliesToNobody(button, message);
    if (hide === hiddenHere.has(button)) continue;
    if (hide) {
      // Already hidden for another reason: not this module's to bring back
      if (button.style.display === 'none') continue;
      hiddenHere.set(button, button.style.display);
      button.style.display = 'none';
    } else {
      button.style.display = hiddenHere.get(button);
      hiddenHere.delete(button);
    }
  }
}
