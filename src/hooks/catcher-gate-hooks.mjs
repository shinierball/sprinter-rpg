/**
 * The Catcher offers on an attack card show the declaration's gate, so a write to
 * the declaration (an Evade, "Take the hit", a catch) re-renders its card on every client.
 */
import { declaredAttacksOf } from '../utils/combat/declared-attacks.mjs';

/** Is a chat message's card on screen now: in the chat log, the notification pane or a chat popout? */
function isCardRendered(id) {
  const chat = globalThis.ui?.chat;
  const roots = [chat?.element, chat?.popout?.element, chat?.notification?.element, globalThis.document?.body];
  return roots.some(root => Array.from(root?.querySelectorAll?.('[data-message-id]') ?? []).some(el => el.dataset?.messageId === id));
}

/**
 * `updateCombat`: re-render the attack card of each declaration the update touched, when that card is on screen.
 * Foundry's `updateMessage` appends a card the log has not rendered (one older than the rendered batch) at the bottom as a copy, so
 * a card that is not rendered is left alone: it is drawn fresh, with the current gate, when it scrolls into view.
 */
function onCombatDeclarationChange(combat, changes) {
  const touched = declaredAttacksOf(changes);
  if (!touched || typeof touched !== 'object') return;
  for (const id of Object.keys(touched)) {
    const message = globalThis.game?.messages?.get?.(id);
    if (message && isCardRendered(id)) globalThis.ui?.chat?.updateMessage?.(message, { notify: false });
  }
}

export function registerCatcherGateHooks() {
  Hooks.on('updateCombat', onCombatDeclarationChange);
}
