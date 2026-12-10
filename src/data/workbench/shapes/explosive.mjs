/**
 * src/data/workbench/shapes/explosive.mjs
 * The thrown explosive: a stick of charge with a gold cap and a curled fuse. A heavier head is a fatter stick; a thrown charge
 * has no haft, so two-handed and reach change nothing here.
 */
import { AXIS_Y, round1 } from '../geometry.mjs';
import { registerWorkbenchShape } from '../registry.mjs';

const STICK_X = 250;
const STICK_LENGTH = 140;
const STICK_HALF = Object.freeze({ plain: 26, heavy: 36 });
const CAP_WIDTH = 14;
const FUSE_RISE = 44;
const GRIP_HALF = 18;
const TIP_GAP = 28;
const SAMPLES = 4;

function drawExplosive(options = {}) {
  const half = options.heavy ? STICK_HALF.heavy : STICK_HALF.plain;
  const top = AXIS_Y - half;
  const bottom = AXIS_Y + half;
  const endX = STICK_X + STICK_LENGTH;
  const along = (y) => Array.from({ length: SAMPLES }, (_, i) => [round1(STICK_X + 12 + ((STICK_LENGTH - 24) * i) / (SAMPLES - 1)), y]);
  return {
    body: [
      { el: 'path', cls: 'string', d: `M${STICK_X},${AXIS_Y} q-30,-${FUSE_RISE} -58,-${FUSE_RISE / 2} t-26,${FUSE_RISE}` },
      { el: 'rect', cls: 'goldfill', x: STICK_X - CAP_WIDTH, y: AXIS_Y - half + 6, width: CAP_WIDTH, height: 2 * half - 12, rx: 3 }
    ],
    strike: `M${STICK_X},${top} L${endX},${top} L${endX},${bottom} L${STICK_X},${bottom}Z`,
    strikeCls: 'wood',
    over: [
      { el: 'line', cls: 'wrapline', x1: STICK_X + 40, y1: top, x2: STICK_X + 40, y2: bottom },
      { el: 'line', cls: 'wrapline', x1: STICK_X + 100, y1: top, x2: STICK_X + 100, y2: bottom }
    ],
    edge: along(top),
    drip: along(bottom),
    socket: [STICK_X, AXIS_Y],
    grip: { x: STICK_X - GRIP_HALF, y: AXIS_Y - GRIP_HALF, w: STICK_LENGTH + GRIP_HALF, h: 2 * GRIP_HALF },
    tip: [round1(endX + TIP_GAP), AXIS_Y]
  };
}

registerWorkbenchShape({ id: 'explosive', labelKey: 'COG.Workbench.Shape.explosive', createTypes: ['weapon', 'attack'], tags: ['weapon.explosive'], draw: drawExplosive });
