/**
 * Scene controls (7.17a): a toggle in the Token tool column that hides the crawler HUD overlays for this browser.
 * Foundry reruns `getSceneControlButtons` only on a reset render, so `refreshHudVisibility` re-renders the controls when
 * the state changes from elsewhere (the Shift+H keybinding, Configure Settings).
 */
import { isHudHidden, setHudHidden, isViewerGaugeHidden, setViewerGaugeHidden } from '../utils/effects/hud-visibility.mjs';
import { worldZeroZone, setWorldZeroZone } from '../utils/effects/zero-zone.mjs';
import { COGAttackSituationsApp } from '../apps/attack-situations-app.mjs';
import { COGObstaclesApp } from '../apps/obstacles-app.mjs';

export function onGetSceneControlButtons(controls) {
  const tools = controls?.tokens?.tools;
  if (!tools || typeof tools !== 'object') return;
  tools.cogHideHud = {
    name: 'cogHideHud',
    order: 90,
    title: 'COG.Hud.HideTool',
    icon: 'fa-solid fa-eye-slash',
    toggle: true,
    active: isHudHidden(),
    onChange: (_event, active) => setHudHidden(active)
  };
  // Hides the viewer gauge alone, for this browser.
  tools.cogHideViewerGauge = {
    name: 'cogHideViewerGauge',
    order: 94,
    title: 'COG.ViewerGauge.HideTool',
    icon: 'fa-solid fa-gauge-high',
    toggle: true,
    active: isViewerGaugeHidden(),
    onChange: (_event, active) => setViewerGaugeHidden(active)
  };
  // GM only: the world zero zone switch (the player never sees this tool).
  tools.cogZeroZone = {
    name: 'cogZeroZone',
    order: 91,
    title: 'COG.Hud.ZeroZoneTool',
    icon: 'fa-solid fa-ban',
    toggle: true,
    visible: Boolean(globalThis.game?.user?.isGM),
    active: worldZeroZone(),
    onChange: (_event, active) => setWorldZeroZone(active)
  };
  // GM only: the Attack Situations window for the scene and the selected tokens (a button, not a toggle).
  if (globalThis.game?.user?.isGM) {
    tools.cogAttackSituations = {
      name: 'cogAttackSituations',
      order: 92,
      title: 'COG.AttackSituation.Window.Tool',
      icon: 'fa-solid fa-shield-halved',
      button: true,
      onChange: () => COGAttackSituationsApp.open()
    };
  }
  addObstaclesTool(tools);
}

/** GM only: the Obstacles window for the viewed scene (a button, not a toggle). */
function addObstaclesTool(tools) {
  if (globalThis.game?.user?.isGM) {
    tools.cogObstacles = {
      name: 'cogObstacles',
      order: 93,
      title: 'COG.Obstacle.Overview.Tool',
      icon: 'fa-solid fa-triangle-exclamation',
      button: true,
      onChange: () => COGObstaclesApp.open()
    };
  }
}
