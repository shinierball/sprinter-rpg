/**
 * Page 0's last-roll line follows the chat: when a check card lands (or its record changes, as a reroll does), every open
 * crawler sheet of the actor that rolled re-renders its play page. Sheets that never showed page 0 are left alone.
 * A combat change does the same for the sheets of its combatants (the round strip).
 */
import { openApplications } from '../compat.mjs';
import { readCheckRecord } from '../utils/roll/check-assists.mjs';
import { peekPageZeroView } from '../sheets/page-zero/context.mjs';
import { combatantOfActor } from '../documents/combat/combatants.mjs';

/** `createChatMessage` / `updateChatMessage` handler: re-render the play page of the roller's open sheets. */
async function onChatMessageRefreshPageZero(message) {
  const record = readCheckRecord(message);
  if (!record) return 0;
  let count = 0;
  for (const app of openApplications()) {
    if (app?.actor?.uuid !== record.rollerUuid || app.rendered === false || !peekPageZeroView(app)) continue;
    await app.render({ parts: ['page0'] });
    count++;
  }
  return count;
}

/**
 * `updateCombat` / `deleteCombat` handler: the round strip reads combat state, so every open sheet that has shown page 0
 * and whose actor fights in this combat re-renders its play page (the round strip and the incoming list).
 */
async function onCombatRefreshPageZero(combat) {
  let count = 0;
  for (const app of openApplications()) {
    if (!app?.actor || app.rendered === false || !peekPageZeroView(app) || !combatantOfActor(combat, app.actor)) continue;
    await app.render({ parts: ['page0'] });
    count++;
  }
  return count;
}

export function registerPageZeroHooks() {
  for (const hook of ['createChatMessage', 'updateChatMessage']) Hooks.on(hook, onChatMessageRefreshPageZero);
  for (const hook of ['updateCombat', 'deleteCombat']) Hooks.on(hook, onCombatRefreshPageZero);
}
