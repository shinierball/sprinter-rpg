/**
 * src/data/workbench/shapes/gear/barding.mjs
 * The barding (10.58 section 4): a horse blanket with a stripe and tassels along its hem. Its noun is Barding.
 */
import { registerGearShape, slotOf } from './props.mjs';

const BLANKET = 'M130,70 Q320,40 510,70 V250 H130Z';
const STRIPE = Object.freeze({ x: 130, y: 130, w: 380, h: 28 });
const TASSEL_XS = Object.freeze([150, 210, 270, 330, 390, 450, 490]);
const HEM_Y = 250;
const TASSEL_LENGTH = 44;

registerGearShape({
  id: 'barding',
  matches: (system) => slotOf(system) === 'barding',
  draw() {
    return {
      body: TASSEL_XS.map((x) => ({ el: 'line', cls: 'band', x1: x, y1: HEM_Y, x2: x, y2: HEM_Y + TASSEL_LENGTH })),
      strike: BLANKET,
      strikeCls: 'wool',
      over: [{ el: 'rect', cls: 'linen', x: STRIPE.x, y: STRIPE.y, width: STRIPE.w, height: STRIPE.h }],
      edge: [[130, 70], [320, 55], [510, 70], [510, HEM_Y]],
      drip: [[130, HEM_Y], [320, HEM_Y], [510, HEM_Y]],
      socket: [320, 190],
      grip: { ...STRIPE },
      tip: [320, 100]
    };
  }
});
