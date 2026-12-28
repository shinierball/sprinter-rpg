import { SYSTEM_ID } from '../../constants.mjs';
import { getCurrentFloor, CURRENT_FLOOR_SETTING } from '../../utils/floor/current-floor.mjs';
import { registerRelayAction, requestRelay } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { openApplications } from '../../compat.mjs';
import { floorLabel } from '../../utils/floor/floor-number.mjs';
import { SECONDS_PER_HOUR } from '../../utils/time/timing.mjs';
import { captureFloorExit } from './popularity-checklist.mjs';
import { postFloorPetReminder } from './pet-floor-reminder.mjs';
import { postCollapseOffer } from './floor-collapse-offer.mjs';
import { postInterestCard } from './trade-interest.mjs';
import { bookCollapseHours } from '../../utils/floor/collapse-time.mjs';
import { postChecklistDue } from './popularity-checklist-due.mjs';
import { onFloorChanged } from './transform-cue-events.mjs';

/** World setting: how many crawlers are left alive. */
export const CRAWLER_COUNT_SETTING = 'crawlerCount';
/** World setting: the time left on the floor. */
export const FLOOR_TIMER_SETTING = 'floorTimer';

export const RELAY_ACTION_DECREMENT_FLOOR_TIMER = 'decrementFloorTimer';

/**
 * Most hours one decrement request may take off the floor clock. The callers are a rest (at most a 30-hour
 * full day's rest) and a party grind (the Grind app's hours input is capped at 24).
 */
export const MAX_FLOOR_TIMER_DECREMENT = 30;

/** @returns {number|null} the hours when finite and in (0, MAX_FLOOR_TIMER_DECREMENT], else null */
function validDecrementHours(raw) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  return raw > 0 && raw <= MAX_FLOOR_TIMER_DECREMENT ? raw : null;
}

function requesterOwnsActor(actor, user) {
  if (!actor || !user) return false;
  if (user.isGM) return true;
  if (typeof actor.testUserPermission === 'function') return Boolean(actor.testUserPermission(user, 'OWNER'));
  const own = actor.ownership || {};
  const OWNER = globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
  return (Number(own[user.id] ?? own.default ?? 0) || 0) >= OWNER;
}

let floorTimerQueue = Promise.resolve();
/** Run `fn` after every earlier floor-clock write has settled, so concurrent requests all land. */
function enqueueFloorTimer(fn) {
  const run = floorTimerQueue.then(fn);
  floorTimerQueue = run.catch(() => {});
  return run;
}

registerRelayAction(RELAY_ACTION_DECREMENT_FLOOR_TIMER, {
  authorize: (payload, user) => {
    if (validDecrementHours(payload?.hours) === null) return false;
    // A party grind names every crawler it grinds for: the requester must own each of them.
    if (payload?.actorUuids !== undefined) {
      const uuids = payload.actorUuids;
      return Array.isArray(uuids) && uuids.length > 0 && uuids.every((uuid) => requesterOwnsActor(resolveActorByUuid(uuid), user));
    }
    return requesterOwnsActor(resolveActorByUuid(payload?.actorUuid), user);
  },
  apply: (payload) => enqueueFloorTimer(async () => {
    const h = validDecrementHours(payload?.hours);
    if (h === null) return getFloorTimer();
    // Read inside the queue so two players resting together both subtract.
    return applyDungeonTime(hoursToSeconds(h));
  })
});

/** Seconds in `hours`, free of float noise (so 1/6 h is 600 s). */
function hoursToSeconds(hours) {
  return Math.round(hours * SECONDS_PER_HOUR * 1000) / 1000;
}

/** GM side of `advanceDungeonTime`: lower the floor timer, then move Foundry world time. Call inside the queue. */
async function applyDungeonTime(seconds) {
  const next = Math.max(0, Math.round((getFloorTimer() - seconds / SECONDS_PER_HOUR) * 1e6) / 1e6);
  await setFloorTimer(next);
  const time = globalThis.game?.time;
  if (typeof time?.advance === 'function') await time.advance(seconds);
  return next;
}

let warnedGMOnly = false;
/** Non-GM callers of the world setters get one notice and no write (players change the clock only via the relay). */
function refuseNonGMWrite() {
  if (!warnedGMOnly) {
    warnedGMOnly = true;
    globalThis.ui?.notifications?.warn?.('Only the GM can change the floor clock.');
  }
}

function isNonGM() {
  return Boolean(globalThis.game?.user) && globalThis.game.user.isGM === false;
}

/**
 * Active global floor environment getters & setters
 */
export { getCurrentFloor };

export { floorLabel };

export async function setCurrentFloor(floor) {
  const parsed = parseInt(floor, 10);
  const val = Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
  if (!globalThis.game?.settings?.set) return val;
  if (isNonGM()) {
    refuseNonGMWrite();
    return getCurrentFloor();
  }
  // Both writes start before the first await: a caller that does not await still sees the new floor at once.
  const previousFloor = getCurrentFloor();
  const exit = captureFloorExit(val, { currentFloor: previousFloor, timer: getFloorTimer() });
  try {
    await globalThis.game.settings.set(SYSTEM_ID, CURRENT_FLOOR_SETTING, val);
  } catch (_) {}
  const left = await exit;
  if (left) await postChecklistDue('floor', { floor: left.floor });
  if (val > previousFloor) {
    await postFloorPetReminder();
    await postCollapseOffer(val, { clockHours: getFloorTimer() });
    await postInterestCard(val);
  }
  return val;
}

export function getFloorTimer() {
  try {
    const val = globalThis.game?.settings?.get?.(SYSTEM_ID, FLOOR_TIMER_SETTING);
    const parsed = parseFloat(val);
    return Number.isFinite(parsed) ? parsed : bookCollapseHours(1);
  } catch (_) {
    return bookCollapseHours(1);
  }
}

export async function setFloorTimer(hours) {
  const parsed = Number(hours);
  const val = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  if (!globalThis.game?.settings?.set) return val;
  if (isNonGM()) {
    refuseNonGMWrite();
    return getFloorTimer();
  }
  try {
    await globalThis.game.settings.set(SYSTEM_ID, FLOOR_TIMER_SETTING, val);
  } catch (_) {}
  return val;
}

/**
 * Let dungeon time pass: lower the floor timer by `seconds` of hours and advance Foundry world time by the same
 * amount (the clock every cooldown and timed effect runs on, 3.12). World time moves the full amount even when
 * the floor timer is already at 0. The GM writes directly; a player asks the GM through the relay, which checks
 * that the player owns `actorUuid`. With no GM reachable nothing changes.
 * @param {number} seconds
 * @param {{ actorUuid?: string, actorUuids?: string[] }} [opts] the actor the time is spent for (required for players);
 *   `actorUuids` names every actor of a party session, and the relay then requires the player to own each
 * @returns {Promise<number|null>} the floor timer in hours after the change (unchanged when refused), null without settings
 */
export async function advanceDungeonTime(seconds, { actorUuid, actorUuids } = {}) {
  if (!globalThis.game?.settings) return null;
  const s = Number(seconds) || 0;
  if (s <= 0) return getFloorTimer();
  if (isNonGM()) {
    const reply = await requestRelay(RELAY_ACTION_DECREMENT_FLOOR_TIMER, { hours: s / SECONDS_PER_HOUR, actorUuid, ...(actorUuids ? { actorUuids } : {}) });
    return reply.ok && Number.isFinite(reply.result) ? reply.result : getFloorTimer();
  }
  return enqueueFloorTimer(() => applyDungeonTime(s));
}

/**
 * Take hours off the floor clock: `advanceDungeonTime(hours * SECONDS_PER_HOUR)`, so world time moves with it.
 * @param {number} hours
 * @param {{ actorUuid?: string }} [opts] the actor the time is spent for (required for players)
 * @returns {Promise<number|null>} the clock after the change (unchanged when refused), null without settings
 */
export async function decrementFloorTimer(hours, opts = {}) {
  const h = Number(hours) || 0;
  if (!globalThis.game?.settings) return null;
  if (h <= 0) return getFloorTimer();
  return advanceDungeonTime(hoursToSeconds(h), opts);
}

/**
 * Re-render open windows and the floor/crawler clock HUDs. Wired as the
 * `onChange` handler of the currentFloor, floorTimer and crawlerCount settings,
 * so every client refreshes whenever any of them changes.
 */
/**
 * Every actor whose prepared data may read the current floor: all world actors (a mob's health bars and Damage
 * Resistance, a pet's Ranks, any actor's floor-ranked skills and a crawler's acting Ranks) plus the synthetic actor of
 * each unlinked token on any scene. A linked token's actor is its world actor, so a set keeps it to one reset.
 * @returns {Set<object>}
 */
function actorsReadingFloor() {
  const actors = new Set();
  for (const actor of globalThis.game?.actors ?? []) if (actor) actors.add(actor);
  for (const scene of globalThis.game?.scenes ?? []) {
    for (const token of scene?.tokens ?? []) {
      if (token?.actorLink === false && token.actor) actors.add(token.actor);
    }
  }
  return actors;
}

/**
 * Prepare every actor that may read the Floor again, then redraw the open windows and the clocks. Shared by a change of
 * the current floor and a change of the AI Imbalance dial (a mob counts the Floor plus the dial's bonus).
 */
export function reprepareFloorReaders() {
  for (const actor of actorsReadingFloor()) actor.reset?.();
  refreshEnvironmentDisplays();
}

/**
 * The current floor changed: every actor can derive from it (a crawler's acting Skill Ranks, a mob's Damage Resistance
 * and Health, a floor-ranked skill on any actor), so world actors and unlinked token actors are prepared again before
 * the open windows draw.
 */
export function onCurrentFloorChange() {
  reprepareFloorReaders();
  globalThis.Hooks?.callAll?.('cogFloorChanged', { floor: getCurrentFloor() });
  void onFloorChanged();
}

export function refreshEnvironmentDisplays() {
  for (const app of openApplications()) {
    if (typeof app.render === 'function') app.render(false);
  }
  const cog = globalThis.CONFIG?.COG;
  const huds = [cog?.floorClockHUD || globalThis.cog?.floorClockHUD, cog?.crawlerClockHUD || globalThis.cog?.crawlerClockHUD];
  for (const hud of huds) {
    if (typeof hud?.get === 'function') hud.get().render({ force: true });
  }
}

export function getCrawlerCount() {
  try {
    const val = globalThis.game?.settings?.get?.(SYSTEM_ID, CRAWLER_COUNT_SETTING);
    const parsed = parseInt(String(val).replace(/,/g, ''), 10);
    return Number.isFinite(parsed) ? parsed : 1000000;
  } catch (_) {
    return 1000000;
  }
}

export async function setCrawlerCount(count) {
  const raw = String(count ?? '').replace(/,/g, '').trim();
  const parsed = parseInt(raw, 10);
  const val = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  if (!globalThis.game?.settings?.set) return val;
  if (isNonGM()) {
    refuseNonGMWrite();
    return getCrawlerCount();
  }
  try {
    await globalThis.game.settings.set(SYSTEM_ID, CRAWLER_COUNT_SETTING, val);
  } catch (_) {}
  return val;
}

export async function decrementCrawlerCount(amount = 1) {
  const cur = getCrawlerCount();
  const dec = parseInt(String(amount ?? '').replace(/,/g, ''), 10) || 1;
  const nextVal = Math.max(0, cur - dec);
  return setCrawlerCount(nextVal);
}

export async function incrementCrawlerCount(amount = 1) {
  const cur = getCrawlerCount();
  const inc = parseInt(String(amount ?? '').replace(/,/g, ''), 10) || 1;
  const nextVal = cur + inc;
  return setCrawlerCount(nextVal);
}
