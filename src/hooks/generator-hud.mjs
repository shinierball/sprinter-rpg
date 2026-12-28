/**
 * Token HUD badge: a generator that has been shut off shows `[DISARMED]` on its token's HUD, for the
 * GM, so a placed generator that no longer spawns is seen at a glance.
 */
import { generatorConfigOf, isGeneratorActor } from '../utils/generator/generator-config.mjs';
import { localiseKey } from '../utils/lang-text.mjs';
import { hudRoot } from './token-hud-controls.mjs';

const BADGE_CLASS = 'cog-generator-disarmed';

/** `renderTokenHUD(hud, html)`: adds the badge. Returns it, or null when nothing was added. */
export function onRenderGeneratorHud(hud, html) {
  if (!globalThis.game?.user?.isGM) return null;
  const root = hudRoot(html);
  const actor = (hud?.document ?? hud?.object?.document)?.actor;
  if (!root?.querySelector || !isGeneratorActor(actor) || generatorConfigOf(actor.system).state.armed || root.querySelector(`.${BADGE_CLASS}`)) return null;
  const badge = root.ownerDocument.createElement('span');
  badge.className = `cog-state-badge cog-badge-undone ${BADGE_CLASS}`;
  badge.setAttribute('data-tooltip-text', localiseKey('COG.MobGenerator.Sheet.DisarmedTip'));
  badge.textContent = localiseKey('COG.MobGenerator.Sheet.Disarmed');
  (root.querySelector('.col.right') ?? root).appendChild(badge);
  return badge;
}
