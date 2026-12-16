/**
 * The "Run scenario" / "Start the fight" button of an encounter card or a party Grind card (10.78f). The GM's only: a
 * player's click does nothing. The hub tag and scenario id come from the button, and the card must be a GM's own.
 */
import { isGmAuthored } from '../chat-relay.mjs';
import { parseHubTag } from '../../data/tag-vocabulary.mjs';
import { findHub } from '../../documents/hub/find.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { runScenario } from '../../documents/hub/run-scenario.mjs';

/** @param {Event} event @param {HTMLElement} button @param {ChatMessage} message */
export async function handleHubRunScenario(event, button, message) {
  if (!globalThis.game?.user?.isGM || !isGmAuthored(message)) return null;
  const parsed = parseHubTag(String(button?.dataset?.hub ?? ''));
  const found = parsed ? findHub(parsed.kind, parsed.key) : null;
  if (!found) { globalThis.ui?.notifications?.warn(localiseKey('COG.Hub.Fight.HubGone')); return null; }
  return runScenario({ page: found.page, scenarioId: String(button?.dataset?.scenario ?? '') });
}
