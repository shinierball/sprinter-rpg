/**
 * src/data/workbench/shapes/blade.mjs
 * The straight blade: one drawing function, three sets of dimensions (the longsword, the dagger and the rapier).
 */
import { AXIS_Y, gripWraps, round1, pointText } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

/** Sizes in drawing units: the grip one-handed and two-handed, the blade with and without reach, the half-width plain and heavy. */
const LONGSWORD = Object.freeze({ grip: 74, grip2: 124, len: 300, len2: 380, half: 12, half2: 19 });
const DAGGER = Object.freeze({ grip: 54, grip2: 88, len: 150, len2: 215, half: 10, half2: 15 });
const RAPIER = Object.freeze({ grip: 60, grip2: 100, len: 340, len2: 420, half: 5, half2: 9 });

const POMMEL_RADIUS = 10;
const GUARD_WIDTH = 12;
const GUARD_OVERHANG = 20;
/** The tip of the blade tapers over this much of its length, at most. */
const TAPER = 46;

function drawBlade(options, d) {
  const grip = options.twoHanded ? d.grip2 : d.grip;
  const len = options.reach ? d.len2 : d.len;
  const half = options.heavy ? d.half2 : d.half;
  const x0 = (640 - (POMMEL_RADIUS + 4 + grip + GUARD_WIDTH + len)) / 2 + POMMEL_RADIUS + 4;
  const gx = x0 + grip;
  const bx = gx + GUARD_WIDTH;
  const tip = bx + len;
  const shoulder = tip - Math.min(TAPER, len * 0.3);
  return {
    body: [
      { el: 'circle', cls: 'goldfill', cx: round1(x0 - 5), cy: AXIS_Y, r: POMMEL_RADIUS },
      { el: 'rect', cls: 'wood', x: round1(x0), y: AXIS_Y - 8, width: grip, height: 16, rx: 3 },
      ...gripWraps(x0, gx, AXIS_Y - 8, AXIS_Y + 8),
      { el: 'rect', cls: 'goldfill', x: round1(gx), y: AXIS_Y - half - GUARD_OVERHANG, width: GUARD_WIDTH, height: 2 * half + 2 * GUARD_OVERHANG, rx: 3 }
    ],
    strike: `M${pointText([bx, AXIS_Y - half])} L${pointText([shoulder, AXIS_Y - half])} L${pointText([tip, AXIS_Y])} L${pointText([shoulder, AXIS_Y + half])} L${pointText([bx, AXIS_Y + half])}Z`,
    over: [{ el: 'line', cls: 'fuller', x1: round1(bx + 8), y1: AXIS_Y, x2: round1(shoulder - 14), y2: AXIS_Y }],
    edge: [[bx + 8, AXIS_Y - half], [shoulder, AXIS_Y - half], [tip - 8, AXIS_Y - 3]],
    drip: [[bx + 14, AXIS_Y + half], [shoulder, AXIS_Y + half]],
    socket: [gx + 6, AXIS_Y],
    grip: { x: round1(x0), y: AXIS_Y - 12, w: grip, h: 24 },
    tip: [tip + 28, AXIS_Y]
  };
}

registerWorkbenchShape({ id: 'longsword', labelKey: 'COG.Workbench.Shape.longsword', createTypes: ['weapon', 'attack'], tags: ['weapon.longsword'], draw: (options = {}) => drawBlade(options, LONGSWORD) });
registerWorkbenchShape({ id: 'dagger', labelKey: 'COG.Workbench.Shape.dagger', createTypes: ['weapon', 'attack'], tags: ['weapon.dagger'], draw: (options = {}) => drawBlade(options, DAGGER) });
registerWorkbenchShape({ id: 'rapier', labelKey: 'COG.Workbench.Shape.rapier', createTypes: ['weapon', 'attack'], tags: ['weapon.rapier'], draw: (options = {}) => drawBlade(options, RAPIER) });
