/**
 * Page 0's last-roll line follows the chat: when a check card lands (or its record changes, as a reroll does), every open
 * crawler sheet of the actor that rolled re-renders its play page. Sheets that never showed page 0 are left alone.
 * A combat change does the same for the sheets of its combatants (the round strip).
 */
import { openApplications } from '../compat.mjs';
import { readCheckRecord } from '../utils/roll/check-assists.mjs';
import { peekPageZeroView } from '../sheets/page-zero/context.mjs';
import { combatantOfActor } from '../documents/combat/combatants.mjs';
import { liveFlag } from '../utils/live-flags.mjs';

/** `createChatMessage` / `updateChatMessage` handler: re-render the play page of the roller's open sheets. */
async function onChatMessageRefreshPageZero(message) {
  const record = readCheckRecord(message);
  if (!record) return 0;
  let count = 0;
  for (const app of openApplications()) {
    if (app?.actor?.uuid !== record.rollerUuid || app.rendered === false || !peekPageZeroView(app)) continue;
    await app.render({ parts: ['play'] });
    count++;
  }
  return count;
}

/**
 * `updateCombat` / `deleteCombat` handler: the round strip reads combat state, so every open sheet that has shown page 0
 * and whose actor fights in this combat re-renders its play page (the round strip and the incoming list).
 * With `potion-sickness-waste` on, a crawler sheet's page 1 Hotlist reads the round too (the Sickness badge), so its
 * `core` part re-renders as well, whether or not the sheet has shown page 0 (Question 5450 b).
 */
async function onCombatRefreshPageZero(combat) {
  const hotlistToo = liveFlag('potion-sickness-waste');
  let count = 0;
  for (const app of openApplications()) {
    if (!app?.actor || app.rendered === false || !combatantOfActor(combat, app.actor)) continue;
    const parts = peekPageZeroView(app) ? ['play'] : [];
    if (hotlistToo && app.actor.type === 'crawler' && app.constructor?.PARTS?.core) parts.push('core');
    if (!parts.length) continue;
    await app.render({ parts });
    count++;
  }
  return count;
}

export function registerPageZeroHooks() {
  for (const hook of ['createChatMessage', 'updateChatMessage']) Hooks.on(hook, onChatMessageRefreshPageZero);
  for (const hook of ['updateCombat', 'deleteCombat']) Hooks.on(hook, onCombatRefreshPageZero);
}
