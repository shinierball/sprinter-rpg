/**
 * src/data/workbench/shapes/hanger.mjs
 * The coat hanger (10.58 section 4, Question 3927 (a)): a wire hanger holding a draped cloth, with a blank luggage tag tied to the
 * hook. The gear Workbench's fallback drawing, for a slot no shape draws (a homebrew slot) and for every slot until its own drawing
 * is registered. Not registered: the gear kind names it as its `fallbackShape`. No text in the drawing (the tag is blank): the
 * slot's label is the drawing's `aria-label`, put there by the window from the kind's `drawOptions.slotLabel`.
 *
 * Its `tip` lies mid-cloth, so nine tip marks spread 24 apart above and below it stay inside the box (10.58 section 4).
 */
import { pointText } from '../geometry.mjs';

const HOOK = Object.freeze({ x: 320, base: 52, top: 8, curl: [346, -10] });
/** The wire's two arms and its bar, from the hook's foot. */
const ARMS = Object.freeze({ left: [150, 120], right: [490, 120] });
const WIRE_WIDTH = 4;
/** The draped cloth: shoulders on the bar, a hem along y 300. */
const CLOTH = `M${pointText(ARMS.left)} Q320,100 ${pointText(ARMS.right)} L530,300 Q320,322 110,300Z`;
const TAG = Object.freeze({ x: 372, y: 118, w: 56, h: 84 });
const TAG_HOLE = Object.freeze({ cx: 400, cy: 132, r: 5 });
const BAR = Object.freeze({ x: 150, y: 114, w: 340, h: 12 });

export const HANGER_SHAPE = Object.freeze({
  id: 'hanger',
  tags: Object.freeze([]),
  /** @param {{ plated?: boolean, lit?: boolean, worn?: boolean, slotLabel?: string }} [options] unused: one drawing for every draft */
  draw() {
    return {
      body: [
        { el: 'line', cls: 'steel', x1: HOOK.x, y1: HOOK.base, x2: HOOK.x, y2: HOOK.top, strokeWidth: WIRE_WIDTH },
        { el: 'line', cls: 'steel', x1: HOOK.x, y1: HOOK.top, x2: HOOK.curl[0], y2: HOOK.curl[1], strokeWidth: WIRE_WIDTH },
        { el: 'line', cls: 'steel', x1: HOOK.x, y1: HOOK.base, x2: ARMS.left[0], y2: ARMS.left[1], strokeWidth: WIRE_WIDTH },
        { el: 'line', cls: 'steel', x1: HOOK.x, y1: HOOK.base, x2: ARMS.right[0], y2: ARMS.right[1], strokeWidth: WIRE_WIDTH },
        { el: 'line', cls: 'steel', x1: ARMS.left[0], y1: ARMS.left[1], x2: ARMS.right[0], y2: ARMS.right[1], strokeWidth: WIRE_WIDTH }
      ],
      strike: CLOTH,
      strikeCls: 'linen',
      over: [
        { el: 'line', cls: 'wrapline', x1: HOOK.x, y1: HOOK.base, x2: TAG_HOLE.cx, y2: TAG_HOLE.cy },
        { el: 'rect', cls: 'wood', x: TAG.x, y: TAG.y, width: TAG.w, height: TAG.h, rx: 6 },
        { el: 'circle', cls: 'steel', cx: TAG_HOLE.cx, cy: TAG_HOLE.cy, r: TAG_HOLE.r }
      ],
      edge: [[ARMS.left[0], ARMS.left[1]], [320, 105], [ARMS.right[0], ARMS.right[1]], [530, 300]],
      drip: [[110, 300], [320, 316], [530, 300]],
      socket: [320, 150],
      grip: { ...BAR },
      tip: [320, 200]
    };
  }
});
