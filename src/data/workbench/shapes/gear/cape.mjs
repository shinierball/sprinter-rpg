/**
 * src/data/workbench/shapes/gear/cape.mjs
 * The cape (10.58 section 4): a bath towel hung from the shoulders with a safety pin at the collar. Its noun is Cape.
 */
import { registerGearShape, slotOf } from './props.mjs';

const TOWEL = 'M200,50 H440 V300 Q380,326 320,300 Q260,326 200,300Z';
const STRIPES = Object.freeze([{ x: 200, y: 230, w: 240, h: 18 }, { x: 200, y: 262, w: 240, h: 10 }]);
const PIN = Object.freeze({ x: 292, y: 56, w: 56, h: 22 });

registerGearShape({
  id: 'cape',
  matches: (system) => slotOf(system) === 'back',
  draw() {
    return {
      body: [],
      strike: TOWEL,
      strikeCls: 'linen',
      over: [
        ...STRIPES.map(({ x, y, w, h }) => ({ el: 'rect', cls: 'cloth', x, y, width: w, height: h })),
        { el: 'rect', cls: 'steel', x: PIN.x, y: PIN.y, width: PIN.w, height: PIN.h, rx: 11 },
        { el: 'circle', cls: 'steel', cx: PIN.x, cy: PIN.y + PIN.h / 2, r: 9 }
      ],
      edge: [[200, 50], [320, 50], [440, 50], [440, 300]],
      drip: [[200, 300], [320, 300], [440, 300]],
      socket: [320, 90],
      grip: { ...PIN },
      tip: [320, 170]
    };
  }
});
