/**
 * src/data/workbench/shapes/gear/pack.mjs
 * The backpack (10.58 section 4): a rucksack with a front pocket and one strap broken off at its end. Its noun is Pack.
 */
import { registerGearShape, slotOf } from './props.mjs';

const SACK = 'M200,80 Q320,40 440,80 V300 Q320,326 200,300Z';
const POCKET = Object.freeze({ x: 240, y: 190, w: 160, h: 90 });
const FLAP = Object.freeze({ x: 215, y: 100, w: 210, h: 50 });
const STRAP_W = 20;
const GOOD_STRAP = Object.freeze({ x: 160, y: 90, h: 190 });
const BROKEN_STRAP = Object.freeze({ x: 480, y: 90, h: 80 });

registerGearShape({
  id: 'pack',
  matches: (system) => slotOf(system) === 'pack',
  draw() {
    return {
      body: [
        { el: 'line', cls: 'band', x1: GOOD_STRAP.x, y1: GOOD_STRAP.y, x2: GOOD_STRAP.x, y2: GOOD_STRAP.y + GOOD_STRAP.h },
        { el: 'line', cls: 'band', x1: BROKEN_STRAP.x, y1: BROKEN_STRAP.y, x2: BROKEN_STRAP.x, y2: BROKEN_STRAP.y + BROKEN_STRAP.h },
        { el: 'line', cls: 'string', x1: BROKEN_STRAP.x, y1: BROKEN_STRAP.y + BROKEN_STRAP.h, x2: BROKEN_STRAP.x + STRAP_W, y2: BROKEN_STRAP.y + BROKEN_STRAP.h + 24 }
      ],
      strike: SACK,
      strikeCls: 'cloth',
      over: [
        { el: 'rect', cls: 'wood', x: FLAP.x, y: FLAP.y, width: FLAP.w, height: FLAP.h, rx: 14 },
        { el: 'rect', cls: 'wool', x: POCKET.x, y: POCKET.y, width: POCKET.w, height: POCKET.h, rx: 10 },
        { el: 'circle', cls: 'goldfill', cx: 320, cy: 160, r: 12 }
      ],
      edge: [[200, 80], [320, 62], [440, 80], [440, 300]],
      drip: [[200, 300], [320, 314], [440, 300]],
      socket: [320, 160],
      grip: { ...FLAP },
      tip: [320, 235]
    };
  }
});
