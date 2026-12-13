/**
 * Token HUD button: Pick Up (core p. 69: 10 ft of Move). Shown to the GM and to the token's owner while a running combat has
 * a combatant for the token; the click spends from that token's own combatant, so one unlinked token of a group picks up alone.
 */
import { langText } from '../utils/lang-text.mjs';
import { pickUp, pickUpOffered } from '../documents/combat/spent-feet.mjs';
import { addControl, hudRoot } from './token-hud-controls.mjs';

const text = langText({ 'COG.Movement.PickUp.HudButton': 'Pick Up (10 ft)' });

/** `renderTokenHUD(hud, html)`: adds the Pick Up button. Returns the button, or null when nothing was added. */
export function onRenderPickUpHud(hud, html) {
  const root = hudRoot(html);
  const doc = hud?.document ?? hud?.object?.document;
  if (!root?.querySelector || !doc?.actor || root.querySelector('.cog-pick-up-open')) return null;
  if (globalThis.game?.user?.isGM !== true && doc.isOwner !== true) return null;
  if (!pickUpOffered(doc.actor, { tokenDoc: doc })) return null;
  return addControl(root, {
    cls: 'cog-pick-up-open', label: text('COG.Movement.PickUp.HudButton'), icon: 'fa-hand',
    onClick: async () => { await pickUp(doc.actor, { tokenDoc: doc }); }
  });
}
