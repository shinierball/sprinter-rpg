/**
 * The "Run scenario" / "Start the fight" button of an encounter card or a party Grind card (10.78f). The GM's only: a
 * player's click does nothing. The hub tag and scenario id come from the button, and the card must be a GM's own.
 */
import { isGmAuthored } from '../chat-relay.mjs';
import { parseHubTag } from '../../data/tag-vocabulary.mjs';
import { findHub } from '../../documents/hub/find.mjs';
import { localiseKey } from '../../utils/lang-text.mjs';
import { runScenario } from '../../documents/hub/run-scenario.mjs';
import { cardRunBand } from '../../utils/hub/band-options.mjs';
import { HUB_RUN_BAND_SELECTOR } from '../render/hub-run-band.mjs';

/** @param {Event} event @param {HTMLElement} button @param {ChatMessage} message */
export async function handleHubRunScenario(event, button, message) {
  if (!globalThis.game?.user?.isGM || !isGmAuthored(message)) return null;
  const parsed = parseHubTag(String(button?.dataset?.hub ?? ''));
  const found = parsed ? findHub(parsed.kind, parsed.key) : null;
  if (!found) { globalThis.ui?.notifications?.warn(localiseKey('COG.Hub.Fight.HubGone')); return null; }
  const scenarioId = String(button?.dataset?.scenario ?? '');
  // The select beside the button (drawn at render time) is read now; a card with none, or a headless one with no value, runs at the reference band
  const select = button?.previousElementSibling?.matches?.(HUB_RUN_BAND_SELECTOR) ? button.previousElementSibling : null;
  const raw = typeof select?.value === 'string' ? select.value : '';
  const scenario = (found.page.system?.scenarios ?? []).find((row) => row?.id === scenarioId) ?? null;
  const { band, known } = cardRunBand(raw, scenario);
  if (!known) globalThis.ui?.notifications?.warn(localiseKey('COG.Hub.Fight.CardBandUnknown', { band: localiseKey(`COG.CombatSim.Band.${band}`) }));
  return runScenario({ page: found.page, scenarioId, band });
}
