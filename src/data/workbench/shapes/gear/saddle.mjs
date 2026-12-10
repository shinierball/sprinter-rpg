/**
 * src/data/workbench/shapes/gear/saddle.mjs
 * The saddle (10.58 section 4): a seat with a raised front and back and a stirrup hung on a strap at each side. Its noun is Saddle.
 */
import { registerGearShape, slotOf } from './props.mjs';

const SEAT = 'M150,150 Q170,70 250,90 Q320,120 390,90 Q470,70 490,150 Q320,200 150,150Z';
const STRAPS = Object.freeze([{ x: 190, y: 160, h: 70 }, { x: 450, y: 160, h: 70 }]);
const STIRRUP = Object.freeze({ w: 56, h: 50, drop: 230 });
const FLAP = Object.freeze({ x: 190, y: 150, w: 260, h: 14 });

registerGearShape({
  id: 'saddle',
  matches: (system) => slotOf(system) === 'saddle',
  draw() {
    return {
      body: STRAPS.map(({ x, y, h }) => ({ el: 'line', cls: 'band', x1: x, y1: y, x2: x, y2: y + h })),
      strike: SEAT,
      strikeCls: 'wood',
      over: [
        { el: 'rect', cls: 'wood', x: FLAP.x, y: FLAP.y, width: FLAP.w, height: FLAP.h, rx: 6 },
        ...STRAPS.map(({ x }) => ({ el: 'rect', cls: 'steel', x: x - STIRRUP.w / 2, y: STIRRUP.drop, width: STIRRUP.w, height: STIRRUP.h, rx: 12 }))
      ],
      edge: [[150, 150], [250, 90], [320, 110], [390, 90], [490, 150]],
      drip: [[150, 150], [320, 175], [490, 150]],
      socket: [320, 130],
      grip: { ...FLAP },
      tip: [320, 140]
    };
  }
});
