/**
 * Default macro hotbar setup.
 */
import { macroKeyOf } from '../data/macro-key.mjs';
import { launcher } from '../data/launchers.mjs';
import { readFlag, writeFlag } from '../utils/flags.mjs';

/** The flag on a user that records the starter hotbar has been set up. */
const HOTBAR_CONFIGURED = 'initialHotbarConfigured';

/**
 * Setup default macro bar shortcuts (slots 1-3) for a given user.
 * Slot 1: Crawler Induction Terminal
 * Slot 2: Combat Metrics
 * Slot 3: Session Manager
 * @param {User} [user=game.user] - The target Foundry user
 * @param {object} [options={}] - Configuration options
 * @param {boolean} [options.force=false] - Force assignment even if already configured
 */
export async function setupInitialHotbar(user = globalThis.game?.user, { force = false } = {}) {
  if (!user) return;
  if (!force && readFlag(user, HOTBAR_CONFIGURED)) {
    return;
  }

  const findMacro = (key) => {
    if (globalThis.game?.macros?.find) {
      const found = globalThis.game.macros.find(m => macroKeyOf(m) === key);
      if (found) return found;
    }
    if (Array.isArray(globalThis.game?.macros)) {
      const found = globalThis.game.macros.find(m => macroKeyOf(m) === key);
      if (found) return found;
    }
    return null;
  };

  const macroCreator = findMacro(launcher('crawler-creator').macroKey);
  const macroMetrics = findMacro(launcher('combat-metrics').macroKey);
  const macroSession = findMacro(launcher('session-manager').macroKey);

  const assignments = [
    { slot: 1, macro: macroCreator },
    { slot: 2, macro: macroMetrics },
    { slot: 3, macro: macroSession }
  ];

  for (const { slot, macro } of assignments) {
    if (!macro) continue;
    const currentSlotVal = user.hotbar ? user.hotbar[slot] : null;
    if (force || !currentSlotVal) {
      if (typeof user.assignHotbarMacro === 'function') {
        await user.assignHotbarMacro(macro, slot);
      } else if (typeof user.update === 'function') {
        await user.update({ [`hotbar.${slot}`]: macro.id || macro._id });
      } else if (user.hotbar) {
        user.hotbar[slot] = macro.id || macro._id;
      }
    }
  }

  await writeFlag(user, HOTBAR_CONFIGURED, true);
}
