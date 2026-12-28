/**
 * Contingency wiring.
 * - The `[HELD]` and `[SPENT …]` badges are computed at render, and nothing is written when a day turns or a combat starts or
 *   ends: the open sheets of actors that carry a Contingency (`use`) row re-render then. A new Floor needs nothing here: the
 *   Floor change already re-renders every open application.
 * - A set-up payment belongs to its row's signature: when a carrier's event-trigger rows change or the carrier is deleted, the
 *   client that made the change drops the payments no row matches any more (one write, on a client that may write the actor).
 */
import { pruneSetUp } from '../utils/contingency/contingency-item.mjs';
import { endedDays } from '../utils/time/timing.mjs';
import { openApplications } from '../compat.mjs';
import { isMigrationWrite } from '../documents/migrations/world-migration.mjs';

/** Whether the actor carries an event-trigger row that uses an item. */
const carriesUseRow = (actor) => Array.from(actor?.items ?? []).some((item) => Array.isArray(item.system?.eventTriggers)
  && item.system.eventTriggers.some((row) => row?.kind === 'use'));

/** Re-render the open actor sheets whose actor carries a Contingency row. */
function rerenderContingencySheets() {
  for (const app of openApplications()) {
    const actor = app?.actor ?? app?.document;
    if (actor?.documentName !== 'Actor' || typeof app.render !== 'function' || !carriesUseRow(actor)) continue;
    app.render(false);
  }
}

/** updateWorldTime: a day that ended re-reads the day limits. */
function onContingencyWorldTime(worldTime, delta) {
  if (endedDays(worldTime, worldTime - (Number(delta) || 0)).length > 0) rerenderContingencySheets();
}

/** combatStart / deleteCombat: a combat limit started over. */
function onContingencyCombatChange() {
  rerenderContingencySheets();
}

/** Whether an item update touched its event-trigger rows. */
const touchesEventTriggers = (changes) => Boolean(changes) && (changes.system?.eventTriggers !== undefined || 'system.eventTriggers' in changes);

/** The actor that owns the item, when this client made the change. */
function ownerActorOf(item, options, userId) {
  if (isMigrationWrite(options) || userId !== globalThis.game?.user?.id) return null;
  const actor = item?.parent;
  return actor?.documentName === 'Actor' ? actor : null;
}

/** updateItem: a carrier whose rows changed loses the payments no row matches any more. */
export async function onContingencyItemUpdate(item, changes, options, userId) {
  const actor = touchesEventTriggers(changes) ? ownerActorOf(item, options, userId) : null;
  if (actor) await pruneSetUp(actor);
}

/** deleteItem: a deleted carrier's payments go. */
export async function onContingencyItemDelete(item, options, userId) {
  const actor = ownerActorOf(item, options, userId);
  if (actor) await pruneSetUp(actor);
}

/** Register the hooks (from `init`). */
export function registerContingencyHooks() {
  Hooks.on('updateWorldTime', onContingencyWorldTime);
  Hooks.on('combatStart', onContingencyCombatChange);
  Hooks.on('deleteCombat', onContingencyCombatChange);
  Hooks.on('updateItem', onContingencyItemUpdate);
  Hooks.on('deleteItem', onContingencyItemDelete);
}
