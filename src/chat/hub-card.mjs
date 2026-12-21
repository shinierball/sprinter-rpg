/**
 * src/chat/hub-card.mjs
 * What the Neighborhoods & Quests window posts for the players (10.78c2): a quest card (announced, completed, failed) and
 * the one-line notice of a boon given or ended. Only what the players may know: a quest card holds the name, the pitch and
 * the reward line, never the goal, the summary or a stage. Every value, typed or not, goes through `escapeAttr` (rail 14).
 */
import { escapeAttr } from '../utils/escape-attr.mjs';
import { localiseKey } from '../utils/lang-text.mjs';

/** The quest events a card can announce. */
const QUEST_CARD_EVENTS = Object.freeze(['announce', 'complete', 'fail']);

/**
 * @param {{ event: 'announce'|'complete'|'fail', name: string, pitch?: string, reward?: string }} card
 * @returns {string} chat HTML
 */
export function questCardHtml({ event, name, pitch = '', reward = '' }) {
  const heading = localiseKey(`COG.Hub.Card.Quest.${QUEST_CARD_EVENTS.includes(event) ? event : 'announce'}`);
  const pitchHtml = pitch ? `<p class="cog-hub-card-pitch">${escapeAttr(pitch)}</p>` : '';
  const rewardHtml = reward && event !== 'fail' ? `<p class="cog-hub-card-reward"><strong>${escapeAttr(localiseKey('COG.Hub.View.Reward'))}:</strong> ${escapeAttr(reward)}</p>` : '';
  return `<div class="cog-hub-card cog-hub-quest-card" data-event="${escapeAttr(event)}"><h3>${escapeAttr(heading)}</h3><h4>${escapeAttr(name)}</h4>${pitchHtml}${rewardHtml}</div>`;
}

/**
 * @param {{ event: 'give'|'end', npc: string, buff: string, names: string[] }} line
 * @returns {string} chat HTML
 */
export function boonLineHtml({ event, npc, buff, names }) {
  const key = event === 'end' ? 'COG.Hub.Card.Boon.end' : 'COG.Hub.Card.Boon.give';
  const text = localiseKey(key, { npc, buff, names: names.join(', ') });
  return `<div class="cog-hub-card cog-hub-boon-line">${escapeAttr(text)}</div>`;
}

/** The chat action of a "Start the fight" button; its handler runs the named scenario (chat/actions/hub-run-scenario.mjs). */
export const HUB_RUN_SCENARIO_ACTION = 'crawlerHubRunScenario';

/**
 * The GM's button that runs one of a hub's scenarios. Without a hub and scenario id there is no button.
 * @param {{ hub?: string, scenarioId?: string, name?: string }} offer `hub` is a hub's tag; `name` words the button "Start the fight: <name>" (else "Run scenario")
 * @returns {string} chat HTML ('' when the offer names no scenario)
 */
export function runScenarioButtonHtml({ hub = '', scenarioId = '', name = '' } = {}) {
  if (!hub || !scenarioId) return '';
  const text = name ? localiseKey('COG.Hub.Card.Encounter.Start', { name }) : localiseKey('COG.Hub.Card.Encounter.Run');
  return `<button type="button" class="cog-btn cog-btn-primary" data-action="${HUB_RUN_SCENARIO_ACTION}" data-hub="${escapeAttr(hub)}" data-scenario="${escapeAttr(scenarioId)}" data-gm-only="true"><i class="fa-solid fa-hand-fist"></i> ${escapeAttr(text)}</button>`;
}

/**
 * The card a player's crawler walking into an `encounter` Region whispers the GMs.
 * @param {{ hubName: string, scenario: string, tokenName: string, hub?: string, scenarioId?: string }} card `hub` and `scenarioId` only when both still exist
 * @returns {string} chat HTML
 */
export function encounterCardHtml({ hubName, scenario, tokenName, hub = '', scenarioId = '' }) {
  const line = localiseKey('COG.Hub.Card.Encounter.Line', { token: tokenName, scenario: scenario || localiseKey('COG.Hub.Card.Encounter.Unknown'), hub: hubName });
  return `<div class="cog-hub-card cog-hub-encounter-card"><h3>${escapeAttr(localiseKey('COG.Hub.Card.Encounter.Title'))}</h3><p>${escapeAttr(line)}</p>${runScenarioButtonHtml({ hub, scenarioId })}</div>`;
}
