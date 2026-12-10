/**
 * src/data/workbench/shapes/gear/collar.mjs
 * The pet collar (10.58 section 4): a strap in a loop with a bell under the buckle. Its noun is Collar.
 */
import { arcPoints, circlePath, registerGearShape, slotOf } from './props.mjs';

const LOOP = Object.freeze({ cx: 320, cy: 130, outer: 130, inner: 104 });
const BELL = Object.freeze({ cx: 320, cy: 262, r: 34 });
const BUCKLE = Object.freeze({ x: 292, y: -2, w: 56, h: 36 });
const ARC_POINTS = 9;

registerGearShape({
  id: 'collar',
  matches: (system) => slotOf(system) === 'collar',
  draw() {
    return {
      body: [],
      // Outer clockwise, inner anticlockwise: the nonzero fill rule leaves the neck hole empty.
      strike: `${circlePath(LOOP.cx, LOOP.cy, LOOP.outer)} ${circlePath(LOOP.cx, LOOP.cy, LOOP.inner, true)}`,
      strikeCls: 'wool',
      over: [
        { el: 'rect', cls: 'goldfill', x: BUCKLE.x, y: BUCKLE.y, width: BUCKLE.w, height: BUCKLE.h, rx: 6 },
        { el: 'circle', cls: 'goldfill', cx: BELL.cx, cy: BELL.cy, r: BELL.r },
        { el: 'line', cls: 'wrapline', x1: BELL.cx - 20, y1: BELL.cy + 6, x2: BELL.cx + 20, y2: BELL.cy + 6 },
        { el: 'circle', cls: 'wrapline', cx: BELL.cx, cy: BELL.cy + 16, r: 4 }
      ],
      edge: arcPoints(LOOP.cx, LOOP.cy, LOOP.outer, 180, 360, ARC_POINTS),
      drip: arcPoints(LOOP.cx, LOOP.cy, LOOP.outer, 180, 0, ARC_POINTS),
      socket: [BELL.cx, BELL.cy],
      grip: { ...BUCKLE },
      tip: [LOOP.cx, LOOP.cy]
    };
  }
});
