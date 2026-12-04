/**
 * The party size a banded box row (`partyMin` / `partyMax`) is read against: the crawlers the active session tracks that are
 * not dead, when the opener is one of them; any other opener counts as a party of one.
 */
import { COGSessionEngine } from '../session/session-engine.mjs';
import { isDead } from './dying.mjs';

/**
 * @param {Actor} actor the opener
 * @param {{ tracked?: Actor[] }} [opts] `tracked` replaces the session roster (tests)
 * @returns {{ size: number, source: 'session'|'alone' }}
 */
export function boxPartySize(actor, { tracked } = {}) {
  const roster = tracked ?? COGSessionEngine.getPartyCrawlers({ trackedOnly: true });
  const opener = actor?.id;
  if (!opener || !roster.some((crawler) => crawler?.id === opener)) return { size: 1, source: 'alone' };
  return { size: Math.max(1, roster.filter((crawler) => !isDead(crawler)).length), source: 'session' };
}
