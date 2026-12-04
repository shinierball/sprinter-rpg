/**
 * Token HUD button (GM): opens the Attack Situations window on the HUD's token and the other selected tokens.
 */
import { attackText } from '../utils/attack/attack-text.mjs';
import { COGAttackSituationsApp } from '../apps/attack-situations-app.mjs';
import { addControl, hudRoot } from './token-hud-controls.mjs';

/** `renderTokenHUD(app, html)`: adds the button for the GM. Returns the button, or null when nothing was added. */
export function onRenderSituationHud(hud, html) {
  if (!globalThis.game?.user?.isGM) return null;
  const root = hudRoot(html);
  const doc = hud?.document ?? hud?.object?.document;
  if (!root?.querySelector || !doc || root.querySelector('.cog-situation-open')) return null;
  return addControl(root, {
    cls: 'cog-situation-open', label: attackText('COG.AttackSituation.Window.HudButton'), icon: 'fa-shield-halved',
    onClick: async () => {
      const controlled = (globalThis.canvas?.tokens?.controlled ?? []).map((t) => t.document ?? t);
      const tokens = controlled.some((d) => d.id === doc.id) ? controlled : [doc, ...controlled];
      await COGAttackSituationsApp.open({ tokens, scene: doc.parent ?? undefined });
    }
  });
}
