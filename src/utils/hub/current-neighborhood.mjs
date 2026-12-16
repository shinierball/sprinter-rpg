/**
 * src/utils/hub/current-neighborhood.mjs
 * Where the party is (10.78 6.6): the key of the neighborhood hub the GM marked "Party is here", a world setting.
 * The key alone is stored (`night-market`, not `neighborhood.night-market`); '' means no neighborhood is current.
 */
import { SYSTEM_ID } from '../../constants.mjs';
import { firstScalar } from '../first-scalar.mjs';

/** World setting: the key of the neighborhood the party is in. */
export const CURRENT_NEIGHBORHOOD_SETTING = 'currentNeighborhood';

/** @returns {string} the current neighborhood's key, '' for none */
export function getCurrentNeighborhoodKey() {
  try {
    return String(firstScalar(globalThis.game?.settings?.get?.(SYSTEM_ID, CURRENT_NEIGHBORHOOD_SETTING), '')).trim();
  } catch {
    return '';
  }
}

/**
 * Mark a neighborhood as where the party is ('' clears it). GM only.
 * @param {string} key
 * @returns {Promise<boolean>} false when nothing was written (not a GM)
 */
export async function setCurrentNeighborhoodKey(key) {
  if (globalThis.game?.user?.isGM !== true) return false;
  await globalThis.game.settings.set(SYSTEM_ID, CURRENT_NEIGHBORHOOD_SETTING, String(firstScalar(key, '')).trim());
  return true;
}
