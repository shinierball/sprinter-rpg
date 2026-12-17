/**
 * Render-time work: per-client visibility of interrupt prompt, damage roll and GM-only buttons.
 */

import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';

// An interrupt button is shown only to its interrupter's owners and the GM.
function findInterrupter(btn) {
  const cid = btn.dataset?.combatantId;
  if (cid && game.combat?.combatants) {
    const list = game.combat.combatants;
    const arr = Array.isArray(list) ? list : (list.contents || Array.from(list.values?.() || []));
    const cbt = arr.find(x => x?.id === cid);
    if (cbt?.actor) return cbt.actor;
  }
  return resolveActorByUuid(btn.dataset?.actorUuid);
}

/**
 * Hide each interrupt button the user neither owns nor GMs, and any prompts container
 * whose buttons are all hidden.
 * @param {HTMLElement} root the rendered message element
 */
export function hideForeignInterruptButtons(root) {
  const triggerInterruptButtons = Array.from(root.querySelectorAll('.cog-trigger-interrupt-btn'));
  const containers = new Set();
  for (const btn of triggerInterruptButtons) {
    const container = typeof btn.closest === 'function' ? btn.closest('.cog-interrupt-prompts-container') : null;
    if (container) containers.add(container);
    if (game.user?.isGM || findInterrupter(btn)?.isOwner) continue;
    if (btn.style) btn.style.display = 'none';
    if (btn.dataset) btn.dataset.cogHidden = 'true';
  }
  for (const container of containers) {
    // The ally's "Take the hit" button (10.72) keeps the container open for its owner, who may own no Catcher.
    const inner = typeof container.querySelectorAll === 'function'
      ? Array.from(container.querySelectorAll('.cog-trigger-interrupt-btn, .cog-take-hit-btn')) : [];
    if (inner.length > 0 && inner.every(b => b.dataset?.cogHidden === 'true') && container.style) {
      container.style.display = 'none';
    }
  }
}

/** The card buttons that roll an attacker's damage. */
const DAMAGE_ROLL_BUTTONS = '[data-action="crawlerRollItemDamage"], [data-action="crawlerRollSpellDamage"]';

/**
 * Hide "Roll Damage" from a user who neither owns the attacker nor is the GM. A button whose attacker is gone stays: pressing
 * it says so.
 * @param {HTMLElement} root the rendered message element
 */
export function hideForeignDamageButtons(root) {
  if (game.user?.isGM) return;
  for (const btn of Array.from(root.querySelectorAll(DAMAGE_ROLL_BUTTONS))) {
    if (resolveActorByUuid(btn.dataset?.actorUuid)?.isOwner === false && btn.style) btn.style.display = 'none';
  }
}

/** The GM's own controls: the ones marked so, and the NPC table roll, which cards already in the log carry unmarked. */
const GM_CONTROLS = '[data-gm-only="true"], [data-action="crawlerNpcTable"]';

/**
 * Hide the GM's own card controls (`data-gm-only="true"`, e.g. a declared attack's "Resolve now") from players.
 * @param {HTMLElement} root the rendered message element
 */
export function hideGmOnlyButtons(root) {
  if (game.user?.isGM) return;
  for (const el of Array.from(root.querySelectorAll(GM_CONTROLS))) {
    if (el.style) el.style.display = 'none';
  }
}
