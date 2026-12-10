/**
 * src/data/workbench/shapes/gear/belt.mjs
 * The belt (10.58 section 4): a strap across the box with a novelty buckle at (320, 160). Its noun is Belt.
 */
import { registerGearShape, slotOf } from './props.mjs';

const STRAP = Object.freeze({ x: 40, y: 110, w: 560, h: 100 });
const BUCKLE = Object.freeze({ x: 270, y: 90, w: 100, h: 140 });
const HOLES = Object.freeze([[430, 160], [480, 160], [530, 160]]);

registerGearShape({
  id: 'belt',
  matches: (system) => slotOf(system) === 'belt',
  draw() {
    return {
      body: [],
      strike: `M${STRAP.x},${STRAP.y} H${STRAP.x + STRAP.w} V${STRAP.y + STRAP.h} H${STRAP.x}Z`,
      strikeCls: 'wood',
      over: [
        { el: 'rect', cls: 'goldfill', x: BUCKLE.x, y: BUCKLE.y, width: BUCKLE.w, height: BUCKLE.h, rx: 14 },
        { el: 'rect', cls: 'wood', x: 292, y: 118, width: 56, height: 84, rx: 8 },
        ...HOLES.map(([cx, cy]) => ({ el: 'circle', cls: 'wrapline', cx, cy, r: 7 }))
      ],
      edge: [[40, 110], [320, 110], [600, 110]],
      drip: [[40, 210], [320, 210], [600, 210]],
      socket: [320, 160],
      grip: { ...BUCKLE },
      tip: [470, 160]
    };
  }
});
