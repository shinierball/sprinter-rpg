/**
 * src/data/workbench/shapes/claw.mjs
 * The claw: a forearm ending in a paw with three hooked talons (10.59 section 4.3). Drawn for an attack with the no-hands class
 * `weaponClass.natural`. A heavier hit draws longer talons; hands and reach change nothing. Registered for the attack only.
 */
import { round1 } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const FOREARM = Object.freeze({ x: 100, y: 130, w: 120, h: 60 });
const PAW = Object.freeze({ cx: 260, cy: 160, rx: 50, ry: 55 });
const TALON_BASE_X = 300;
const TALON_ROWS = Object.freeze([118, 160, 202]);
const TALON_HALF = 12;
const TALON_LENGTH = Object.freeze({ normal: 100, heavy: 125 });
const TALON_HOOK = 18;

/** The point of a quadratic curve at its middle. */
const middle = (p0, control, p2) => [0.25 * p0[0] + 0.5 * control[0] + 0.25 * p2[0], 0.25 * p0[1] + 0.5 * control[1] + 0.25 * p2[1]].map(round1);

function drawClaw(options = {}) {
  const length = options.heavy ? TALON_LENGTH.heavy : TALON_LENGTH.normal;
  const talons = TALON_ROWS.map((y) => {
    const base = [TALON_BASE_X, y - TALON_HALF];
    const control = [TALON_BASE_X + length * 0.7, y - TALON_HALF - 2];
    const point = [TALON_BASE_X + length, y + TALON_HOOK];
    const back = [TALON_BASE_X + length * 0.55, y + 6];
    return { base, control, point, back, under: [TALON_BASE_X, y + TALON_HALF] };
  });
  return {
    body: [
      { el: 'rect', cls: 'linen', x: FOREARM.x, y: FOREARM.y, width: FOREARM.w, height: FOREARM.h, rx: 10 },
      ...talons.map(({ base, control, point, back, under }) => ({
        el: 'path', cls: 'stonefill', d: `M${base.join(',')} Q${control.join(',')} ${point.join(',')} Q${back.join(',')} ${under.join(',')}Z`
      }))
    ],
    strike: `M${PAW.cx - PAW.rx},${PAW.cy} a${PAW.rx},${PAW.ry} 0 1,0 ${2 * PAW.rx},0 a${PAW.rx},${PAW.ry} 0 1,0 ${-2 * PAW.rx},0Z`,
    strikeCls: 'linen',
    over: [
      { el: 'circle', cls: 'woodline', cx: PAW.cx, cy: PAW.cy + 6, r: 16 },
      ...[[-20, -24], [0, -32], [20, -24]].map(([dx, dy]) => ({ el: 'circle', cls: 'woodline', cx: PAW.cx + dx, cy: PAW.cy + dy, r: 6 }))
    ],
    edge: talons.map(({ base, control, point }) => middle(base, control, point)),
    drip: talons.map(({ under, back }) => middle(under, back, [TALON_BASE_X + length * 0.9, back[1] + 8])),
    socket: [PAW.cx, PAW.cy + 6],
    grip: { ...FOREARM },
    tip: [TALON_BASE_X + length + 28, TALON_ROWS[1] + TALON_HOOK]
  };
}

registerWorkbenchShape({
  id: 'claw',
  labelKey: 'COG.Workbench.Attack.Shape.Claw',
  createTypes: ['attack'],
  tags: ['weaponClass.natural'],
  draw: drawClaw
});
