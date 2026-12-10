/**
 * src/data/workbench/shapes/firearm.mjs
 * The firearms, side on: a handgun (slide over an angled grip) and a shotgun (stock, forend and a long barrel). A heavier head is
 * a bigger bore (a thicker slide or barrel); a firearm's length and grip are fixed, so two-handed and reach change nothing.
 */
import { AXIS_Y, round1, pointText } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const BOX_WIDTH = 640;
const MUZZLE_GAP = 28;
const HEAVY_SCALE = Object.freeze({ handgun: 1.3, shotgun: 1.45 });
const HANDGUN = Object.freeze({ width: 200, slideTop: -26, slideBottom: 2, gripBottom: 84, gripWidth: 60 });
const SHOTGUN = Object.freeze({ width: 470, stockLength: 130, barrelFrom: 200, half: 8 });

function drawHandgun(options = {}) {
  const s = options.heavy ? HEAVY_SCALE.handgun : 1;
  const x0 = (BOX_WIDTH - (HANDGUN.width + MUZZLE_GAP) * s) / 2;
  const at = (dx, dy) => [round1(x0 + dx * s), round1(AXIS_Y + dy * s)];
  const { width, slideTop, slideBottom, gripBottom, gripWidth } = HANDGUN;
  const sight = at(12, slideTop + 7)[1];
  return {
    body: [
      { el: 'path', cls: 'wood', d: `M${pointText(at(10, slideBottom))} L${pointText(at(10 + gripWidth, slideBottom))} L${pointText(at(gripWidth - 2, gripBottom))} L${pointText(at(0, gripBottom))}Z` },
      { el: 'path', cls: 'woodline', strokeWidth: 3, d: `M${pointText(at(76, slideBottom))} Q${pointText(at(86, 30))} ${pointText(at(112, slideBottom))}` }
    ],
    strike: `M${pointText(at(0, slideTop))} L${pointText(at(width, slideTop))} L${pointText(at(width, slideBottom))} L${pointText(at(0, slideBottom))}Z`,
    over: [{ el: 'line', cls: 'fuller', x1: at(12, 0)[0], y1: sight, x2: at(width - 14, 0)[0], y2: sight }],
    edge: [at(10, slideTop), at(100, slideTop), at(width - 6, slideTop)],
    drip: [at(112, slideBottom), at(width - 6, slideBottom)],
    socket: at(40, slideTop / 2),
    grip: { x: at(10, 0)[0], y: at(0, slideBottom)[1], w: round1(gripWidth * s), h: round1((gripBottom - slideBottom) * s) },
    tip: at(width + MUZZLE_GAP, slideTop / 2)
  };
}

function drawShotgun(options = {}) {
  const th = options.heavy ? HEAVY_SCALE.shotgun : 1;
  const { width, stockLength, barrelFrom, half } = SHOTGUN;
  const x0 = (BOX_WIDTH - (width + MUZZLE_GAP)) / 2;
  const muzzle = x0 + width;
  const h = half * th;
  const bx = round1(x0 + barrelFrom);
  return {
    body: [
      { el: 'path', cls: 'wood', d: `M${x0},${AXIS_Y - 10} L${x0 + stockLength},${AXIS_Y - 8} L${x0 + stockLength},${AXIS_Y + 14} L${x0 + 30},${AXIS_Y + 42} L${x0},${AXIS_Y + 36}Z` },
      { el: 'rect', cls: 'wood', x: round1(x0 + stockLength), y: AXIS_Y - 14, width: barrelFrom - stockLength + 20, height: 28, rx: 4 },
      { el: 'rect', cls: 'wood', x: round1(x0 + barrelFrom + 40), y: round1(AXIS_Y + h), width: 120, height: 14, rx: 6 }
    ],
    strike: `M${bx},${round1(AXIS_Y - h)} L${muzzle},${round1(AXIS_Y - h)} L${muzzle},${round1(AXIS_Y + h)} L${bx},${round1(AXIS_Y + h)}Z`,
    over: [{ el: 'line', cls: 'fuller', x1: round1(bx + 10), y1: round1(AXIS_Y - h + 3), x2: muzzle - 10, y2: round1(AXIS_Y - h + 3) }],
    edge: [[bx, AXIS_Y - h], [bx + 150, AXIS_Y - h], [muzzle - 4, AXIS_Y - h]],
    drip: [[bx + 40, AXIS_Y + h], [muzzle - 4, AXIS_Y + h]],
    socket: [round1(bx - 20), AXIS_Y],
    grip: { x: round1(x0 + stockLength - 10), y: AXIS_Y - 18, w: 90, h: 36 },
    tip: [muzzle + MUZZLE_GAP, AXIS_Y]
  };
}

registerWorkbenchShape({ id: 'handgun', labelKey: 'COG.Workbench.Shape.handgun', createTypes: ['weapon', 'attack'], tags: ['weapon.handgun'], draw: drawHandgun });
registerWorkbenchShape({ id: 'shotgun', labelKey: 'COG.Workbench.Shape.shotgun', createTypes: ['weapon', 'attack'], tags: ['weapon.shotgun'], draw: drawShotgun });
