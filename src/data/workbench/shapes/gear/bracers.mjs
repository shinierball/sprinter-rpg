/**
 * src/data/workbench/shapes/gear/bracers.mjs
 * The bracers (10.58 section 4): two toilet-roll tubes side by side, 120 x 200 each. Its noun is Bracers.
 */
import { registerGearShape, slotOf } from './props.mjs';

const TUBES = Object.freeze([{ x: 190, y: 60, w: 120, h: 200 }, { x: 330, y: 60, w: 120, h: 200 }]);
const BAND_H = 18;

const rectPath = ({ x, y, w, h }) => `M${x},${y} H${x + w} V${y + h} H${x}Z`;

registerGearShape({
  id: 'bracers',
  matches: (system) => slotOf(system) === 'arms',
  draw() {
    return {
      body: [],
      strike: TUBES.map(rectPath).join(' '),
      strikeCls: 'wood',
      over: TUBES.flatMap(({ x, y, w, h }) => [
        { el: 'rect', cls: 'linen', x, y, width: w, height: BAND_H },
        { el: 'rect', cls: 'linen', x, y: y + h - BAND_H, width: w, height: BAND_H }
      ]),
      edge: [[190, 60], [310, 60], [330, 60], [450, 60]],
      drip: [[190, 260], [310, 260], [330, 260], [450, 260]],
      socket: [250, 160],
      grip: { ...TUBES[1], h: BAND_H },
      tip: [390, 160]
    };
  }
});
