/**
 * src/data/workbench/shapes/gear/chest.mjs
 * The torso piece (10.58 section 4): a breastplate cut from a barrel, 300 x 280 with two shoulder straps, when plated; a T-shirt on
 * the same outline when cloth. Its id is `chest`; 10.60's treasure chest is `treasure-chest` (10.57 D20). Its noun is Breastplate
 * or Shirt.
 */
import { registerGearShape, slotOf } from './props.mjs';

const OUTLINE = 'M170,100 V300 Q320,330 470,300 V100 Q470,60 430,60 H370 Q320,100 270,60 H210 Q170,60 170,100Z';
const STRAP_W = 30;
const STRAPS = Object.freeze([{ x: 210, y: 40, w: STRAP_W, h: 60 }, { x: 400, y: 40, w: STRAP_W, h: 60 }]);
const HOOPS = Object.freeze([{ x: 170, y: 140, w: 300, h: 14 }, { x: 170, y: 232, w: 300, h: 14 }]);
const SLEEVES = Object.freeze(['M170,100 L100,160 L130,200 L170,170Z', 'M470,100 L540,160 L510,200 L470,170Z']);
const COLLAR = 'M270,60 Q320,110 370,60 Q320,76 270,60Z';

registerGearShape({
  id: 'chest',
  split: true,
  matches: (system) => slotOf(system) === 'torso',
  draw({ plated } = {}) {
    return {
      body: plated ? [] : SLEEVES.map((d) => ({ el: 'path', cls: 'cloth', d })),
      strike: OUTLINE,
      strikeCls: plated ? 'wood' : 'cloth',
      over: plated
        ? [
          ...HOOPS.map(({ x, y, w, h }) => ({ el: 'rect', cls: 'steel', x, y, width: w, height: h })),
          ...STRAPS.map(({ x, y, w, h }) => ({ el: 'rect', cls: 'linen', x, y, width: w, height: h, rx: 6 }))
        ]
        : [{ el: 'path', cls: 'linen', d: COLLAR }],
      edge: [[170, 100], [210, 60], [270, 60], [320, 100], [370, 60], [430, 60], [470, 100]],
      drip: [[170, 300], [320, 318], [470, 300]],
      socket: [320, 130],
      grip: { ...STRAPS[0] },
      tip: [320, 190]
    };
  }
});
