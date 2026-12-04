/**
 * Lasting hostility hooks: taking off or losing a worn item with a `lapse` reaction row asks first. A Foundry pre-hook is
 * synchronous and cannot wait for a dialog, so the listener cancels the change (it returns `false`), asks, and on a yes
 * makes the same change again marked as confirmed. Only the acting user's client asks.
 */
import { readChanged } from '../documents/actor/duration-expiry.mjs';
import { isMigrationWrite } from '../documents/migrations/world-migration.mjs';
import { LAPSE_CONFIRMED_OPTION, lapsingRowsOf, settleLapse } from '../documents/actor/reaction-lapse.mjs';

/** Items whose question is open, so a second click asks nothing more. */
const asking = new Set();
const keyOf = (item) => item.uuid ?? item.id;

/** Cancel the change when `item` has lapsing rows and nobody has answered yet; ask in the background. */
function holdForAnswer(item, userId, options, reissue) {
  if (options?.[LAPSE_CONFIRMED_OPTION] === true || isMigrationWrite(options)) return undefined;
  if (userId !== globalThis.game?.user?.id) return undefined;
  const rows = lapsingRowsOf(item);
  if (!rows.length) return undefined;
  if (asking.has(keyOf(item))) return false;
  asking.add(keyOf(item));
  void settleLapse(item, rows, reissue)
    .catch((err) => console.error('Sprinter RPG | Lasting hostility failed:', err))
    .finally(() => asking.delete(keyOf(item)));
  return false;
}

function onPreUpdateLapse(item, changes, options, userId) {
  if (readChanged(changes, 'system.equipped') !== false) return undefined;
  return holdForAnswer(item, userId, options, () => item.update(changes, { ...options, [LAPSE_CONFIRMED_OPTION]: true }));
}

function onPreDeleteLapse(item, options, userId) {
  return holdForAnswer(item, userId, options, () => item.delete({ ...options, [LAPSE_CONFIRMED_OPTION]: true }));
}

export function registerReactionLapseHooks() {
  Hooks.on('preUpdateItem', onPreUpdateLapse);
  Hooks.on('preDeleteItem', onPreDeleteLapse);
}
