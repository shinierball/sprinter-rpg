/**
 * src/data/workbench/shapes/gear/greaves.mjs
 * The leg piece (10.58 section 4): two traffic cones cut open when plated, a pair of trousers when cloth. Its noun is Greaves or
 * Trousers.
 */
import { registerGearShape, slotOf } from './props.mjs';

const CONES = Object.freeze(['M180,60 H300 L330,300 H150Z', 'M340,60 H460 L490,300 H310Z']);
const CONE_BANDS = Object.freeze([{ x: 168, y: 130, w: 144, h: 16 }, { x: 328, y: 130, w: 144, h: 16 }]);
const TROUSERS = 'M200,60 H440 L470,300 H350 L320,150 L290,300 H170Z';
const BELT_LOOP = Object.freeze({ x: 200, y: 60, w: 240, h: 20 });

registerGearShape({
  id: 'greaves',
  split: true,
  matches: (system) => slotOf(system) === 'legs',
  draw({ plated } = {}) {
    return {
      body: [],
      strike: plated ? CONES.join(' ') : TROUSERS,
      strikeCls: plated ? 'wool' : 'cloth',
      over: plated
        ? CONE_BANDS.map(({ x, y, w, h }) => ({ el: 'rect', cls: 'linen', x, y, width: w, height: h }))
        : [{ el: 'rect', cls: 'linen', x: BELT_LOOP.x, y: BELT_LOOP.y, width: BELT_LOOP.w, height: BELT_LOOP.h, rx: 4 }],
      edge: [[200, 60], [320, 60], [440, 60]],
      drip: [[170, 300], [290, 300], [350, 300], [470, 300]],
      socket: [320, 100],
      grip: { ...BELT_LOOP },
      tip: [320, 200]
    };
  }
});
