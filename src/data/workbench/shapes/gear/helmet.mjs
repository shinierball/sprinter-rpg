/**
 * src/data/workbench/shapes/gear/helmet.mjs
 * The helmet (10.58 section 4): an upturned colander with a chin strap when plated, a woolly hat with a bobble on the same outline
 * when cloth. Its noun is Helmet or Hat.
 */
import { registerGearShape, slotOf } from './props.mjs';

const DOME = 'M190,230 Q190,90 320,90 Q450,90 450,230Z';
const BRIM = Object.freeze({ x: 170, y: 226, w: 300, h: 22 });
/** Colander holes, in rows across the dome. */
const HOLES = Object.freeze([[260, 150], [320, 130], [380, 150], [230, 190], [290, 180], [350, 180], [410, 190]]);
const BOBBLE = Object.freeze({ cx: 320, cy: 76, r: 26 });
const STRAP = 'M200,248 Q200,330 320,330 Q440,330 440,248';
const BUCKLE = Object.freeze({ x: 292, y: 318, w: 56, h: 24 });

registerGearShape({
  id: 'helmet',
  split: true,
  matches: (system) => slotOf(system) === 'head',
  draw({ plated } = {}) {
    return {
      body: [{ el: 'path', cls: 'woodline', d: STRAP, strokeWidth: 6 }],
      strike: DOME,
      strikeCls: plated ? 'steel' : 'wool',
      over: [
        { el: 'rect', cls: plated ? 'steel' : 'cloth', x: BRIM.x, y: BRIM.y, width: BRIM.w, height: BRIM.h, rx: 8 },
        ...(plated
          ? HOLES.map(([cx, cy]) => ({ el: 'circle', cls: 'wrapline', cx, cy, r: 5 }))
          : [{ el: 'circle', cls: 'wool', cx: BOBBLE.cx, cy: BOBBLE.cy, r: BOBBLE.r }]),
        { el: 'rect', cls: 'goldfill', x: BUCKLE.x, y: BUCKLE.y, width: BUCKLE.w, height: BUCKLE.h, rx: 5 }
      ],
      edge: [[BRIM.x, BRIM.y], [320, BRIM.y], [BRIM.x + BRIM.w, BRIM.y]],
      drip: [[BRIM.x, BRIM.y + BRIM.h], [BRIM.x + BRIM.w, BRIM.y + BRIM.h]],
      socket: [320, 200],
      grip: { ...BUCKLE },
      tip: [320, 110]
    };
  }
});
