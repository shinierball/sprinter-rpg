/**
 * src/data/workbench/shapes/gear/boots.mjs
 * The wellington boot (10.58 section 4): one boot in profile, toe to the right, its sole along y = 300.
 */
import { registerGearShape, slotOf } from './props.mjs';

const BOOT = 'M230,60 H340 V190 Q340,225 395,235 Q475,248 480,278 V300 H190 V268 Q230,262 230,230Z';
const SOLE = Object.freeze({ x: 180, y: 292, w: 310, h: 18 });
const CUFF = Object.freeze({ x: 224, y: 80, w: 122, h: 16 });
const SOLE_Y = SOLE.y + 8;

registerGearShape({
  id: 'boots',
  matches: (system) => slotOf(system) === 'feet',
  draw() {
    return {
      body: [],
      strike: BOOT,
      strikeCls: 'liquid',
      over: [
        { el: 'rect', cls: 'wood', x: SOLE.x, y: SOLE.y, width: SOLE.w, height: SOLE.h, rx: 6 },
        { el: 'rect', cls: 'linen', x: CUFF.x, y: CUFF.y, width: CUFF.w, height: CUFF.h, rx: 5 },
        { el: 'line', cls: 'wrapline', x1: 340, y1: 190, x2: 395, y2: 235 }
      ],
      edge: [[230, 60], [340, 60], [340, 190]],
      drip: [[190, SOLE_Y], [480, SOLE_Y]],
      socket: [285, 150],
      grip: { ...CUFF },
      tip: [430, 238]
    };
  }
});
