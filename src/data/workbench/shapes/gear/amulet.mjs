/**
 * src/data/workbench/shapes/gear/amulet.mjs
 * The pendant (10.58 section 4): a shoelace from (140, 20) to (500, 20) dipping to a disc of radius 50 at (320, 250).
 */
import { arcPoints, circlePath, registerGearShape, slotOf } from './props.mjs';

const DISC = Object.freeze({ cx: 320, cy: 250, r: 50 });
const CORD = 'M140,20 Q200,170 320,200 Q440,170 500,20';
const BAIL = Object.freeze({ x: 296, y: 190, w: 48, h: 14 });
const RIM_POINTS = 6;

registerGearShape({
  id: 'amulet',
  matches: (system) => slotOf(system) === 'neck',
  draw() {
    return {
      body: [{ el: 'path', cls: 'woodline', d: CORD, strokeWidth: 4 }],
      strike: circlePath(DISC.cx, DISC.cy, DISC.r),
      strikeCls: 'steel',
      over: [
        { el: 'rect', cls: 'goldfill', x: BAIL.x, y: BAIL.y, width: BAIL.w, height: BAIL.h, rx: 6 },
        { el: 'circle', cls: 'goldfill', cx: DISC.cx, cy: DISC.cy, r: DISC.r - 18 }
      ],
      edge: arcPoints(DISC.cx, DISC.cy, DISC.r, 180, 360, RIM_POINTS),
      drip: arcPoints(DISC.cx, DISC.cy, DISC.r, 180, 0, RIM_POINTS),
      socket: [DISC.cx, DISC.cy],
      grip: { ...BAIL },
      tip: [320, 130]
    };
  }
});
