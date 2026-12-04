/**
 * The hunger and thirst day card (core p. 76): when the world clock crosses into a new 30-hour day, the GM gets one card
 * for the tracked, living party crawlers, naming how many days ended. Nothing is applied here; the card's buttons do that.
 * Active GM only.
 */
import { isActiveGM } from '../../utils/gm-relay.mjs';
import { endedDays } from '../../utils/time/timing.mjs';
import { exploringHazardsOn } from '../../utils/exploring/exploring-settings.mjs';
import { COGSessionEngine } from '../session/session-engine.mjs';
import { postHungerThirstCard } from '../../chat/hunger-thirst-card.mjs';
import { isDead } from './dying.mjs';

/**
 * Post the day card for the days that ended between two world times.
 * @param {number} now world seconds
 * @param {number} [previous] world seconds before the change
 * @returns {Promise<ChatMessage|null>} the card, or null when no day ended or no one is tracked
 */
async function sweepHungerThirst(now, previous) {
  if (!exploringHazardsOn()) return null;
  const days = endedDays(now, previous);
  if (!days.length) return null;
  // With no session the roster treats every crawler as tracked, so the card needs an active session of its own.
  if (!COGSessionEngine.getActiveSessionId()) return null;
  const crawlers = COGSessionEngine.getPartyCrawlers({ trackedOnly: true }).filter((crawler) => !isDead(crawler));
  if (!crawlers.length) return null;
  return postHungerThirstCard(crawlers, { days: days.length, endedDay: days.at(-1) });
}

let registered = false;
/** Register the day-boundary card (active GM only at run time). Once, from the ready hook; a second call does nothing. */
export function registerHungerThirstHooks() {
  if (registered) return;
  registered = true;
  globalThis.Hooks?.on?.('updateWorldTime', (worldTime, delta) => {
    if (isActiveGM()) return sweepHungerThirst(worldTime, worldTime - (Number(delta) || 0));
  });
}
