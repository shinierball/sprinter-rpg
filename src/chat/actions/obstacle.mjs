/**
 * The one chat action of the obstacle block: a button on an obstacle card calls the button its kind registered
 * (`CONFIG.COG.obstacleCheckKinds[kind].buttons[button]`). The element only says which button of the card's result it is: the
 * kind, the button and its data are read again from the card's flag, never from the page, so a click cannot name another
 * kind or carry other data. A button is the GM's unless the kind marked it for players, and then only while the table lets players have
 * the obstacle controls (Directive 2 keeps the GM able to do anything). A GM's button runs only from a card a GM wrote.
 */
import { OBSTACLE_CHECK_KINDS, obstaclesForPlayers } from '../../data/rules/obstacle-rules.mjs';
import { isGmAuthored } from '../chat-relay.mjs';
import { readObstacleResult } from '../../utils/obstacle/obstacle-result.mjs';

/**
 * @param {Event} event
 * @param {HTMLElement} button the clicked element (`data-kind`, `data-button`, `data-index`)
 * @param {ChatMessage} message the obstacle card
 * @returns {Promise<unknown>} what the kind's button returned, or null when nothing ran
 */
export async function handleObstacleButton(event, button, message) {
  const result = readObstacleResult(message);
  const entry = result?.buttons[Number(button?.dataset?.index)];
  if (!entry || entry.kind !== button.dataset.kind || entry.button !== button.dataset.button) return null;
  const isGM = globalThis.game?.user?.isGM === true;
  if (!isGM && !(entry.forPlayers && obstaclesForPlayers())) return null;
  // A GM's button is read only off a card a GM wrote (the GM's own copy of the result): a player can post a message holding the flag.
  if (!entry.forPlayers && !isGmAuthored(message)) return null;
  const run = OBSTACLE_CHECK_KINDS[entry.kind]?.buttons?.[entry.button];
  if (typeof run !== 'function') return null;
  return run(message, { ...entry.data });
}
