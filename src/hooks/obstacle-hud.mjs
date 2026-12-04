/**
 * Token HUD button: Search. Opens the Search window for the HUD's token, for a GM and for a player who owns the token (unless
 * the table keeps every check with the GM).
 */
import { langText } from '../utils/lang-text.mjs';
import { obstaclesForPlayers } from '../data/rules/obstacle-rules.mjs';
import { COGObstacleSearchApp } from '../apps/obstacle-search-app.mjs';
import { addControl, hudRoot } from './token-hud-controls.mjs';

const text = langText({ 'COG.Obstacle.Search.HudButton': 'Search' });

/** `renderTokenHUD(app, html)`: adds the Search button. Returns the button, or null when nothing was added. */
export function onRenderObstacleHud(hud, html) {
  const isGM = globalThis.game?.user?.isGM === true;
  if (!isGM && !obstaclesForPlayers()) return null;
  const root = hudRoot(html);
  const doc = hud?.document ?? hud?.object?.document;
  if (!root?.querySelector || !doc?.actor || root.querySelector('.cog-obstacle-search-open')) return null;
  if (!isGM && doc.isOwner !== true) return null;
  return addControl(root, {
    cls: 'cog-obstacle-search-open', label: text('COG.Obstacle.Search.HudButton'), icon: 'fa-magnifying-glass',
    onClick: async () => { await COGObstacleSearchApp.open({ token: doc }); }
  });
}
