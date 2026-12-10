/**
 * src/data/workbench/shapes/gear/tattoo.mjs
 * The tattoo (10.58 section 4): a patch of skin with a heart and a blank banner. Its noun is Tattoo.
 */
import { registerGearShape, slotOf } from './props.mjs';

const SKIN = 'M170,70 Q320,40 470,70 Q500,160 470,250 Q320,280 170,250 Q140,160 170,70Z';
const HEART = 'M320,190 C250,140 270,90 320,125 C370,90 390,140 320,190Z';
const BANNER = Object.freeze({ x: 220, y: 200, w: 200, h: 34 });

registerGearShape({
  id: 'tattoo',
  matches: (system) => slotOf(system) === 'tattoo',
  draw() {
    return {
      body: [],
      strike: SKIN,
      strikeCls: 'linen',
      over: [
        { el: 'path', cls: 'wool', d: HEART },
        { el: 'rect', cls: 'cloth', x: BANNER.x, y: BANNER.y, width: BANNER.w, height: BANNER.h, rx: 6 }
      ],
      edge: [[170, 70], [320, 56], [470, 70], [490, 160]],
      drip: [[170, 250], [320, 266], [470, 250]],
      socket: [320, 150],
      grip: { ...BANNER },
      tip: [320, 160]
    };
  }
});
