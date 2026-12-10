/**
 * src/data/workbench/shapes/spell-hand.mjs
 * What the spell fling and the spell plaster share (10.59 section 4.1): a sleeve cuff and an open cartoon hand at the left, a ring on
 * the middle finger, and the three mana sparks over the cuff of a spell that costs Mana. Pure geometry in the drawing box.
 */
import { round1 } from '../geometry.mjs';
import { circlePath } from './gear/props.mjs';

/** The sleeve cuff, the grip (condition tags hang from it). */
export const CUFF = Object.freeze({ x: 60, y: 136, w: 90, h: 48 });
const PALM = Object.freeze({ cx: 190, cy: 160, r: 32 });
/** The four fingers, each a rounded bar reaching right from the palm. */
const FINGERS = Object.freeze([
  { y: 132, len: 50 },
  { y: 146, len: 58 },
  { y: 160, len: 54 },
  { y: 174, len: 44 }
]);
const FINGER_THICKNESS = 12;
/** The ring sits on the middle finger (the second one down): the accuracy gem's socket. */
export const RING = Object.freeze([round1(PALM.cx + 30), 152]);
const RING_RADIUS = 5;
/** The mana sparks of a spell that costs Mana: three crude dots above the cuff. */
const SPARKS = Object.freeze([[78, 112], [104, 98], [130, 114]]);
const SPARK_RADIUS = 4;

/** The cuff and the hand as body layers, and the ring and (when `charged`) the sparks as layers over the picture. */
export function handLayers({ charged = false } = {}) {
  return {
    body: [
      { el: 'rect', cls: 'cloth', x: CUFF.x, y: CUFF.y, width: CUFF.w, height: CUFF.h, rx: 8 },
      ...FINGERS.map(({ y, len }) => ({ el: 'rect', cls: 'linen', x: PALM.cx, y, width: len, height: FINGER_THICKNESS, rx: FINGER_THICKNESS / 2 })),
      { el: 'path', cls: 'linen', d: circlePath(PALM.cx, PALM.cy, PALM.r) }
    ],
    over: [
      { el: 'circle', cls: 'goldfill', cx: RING[0], cy: RING[1], r: RING_RADIUS },
      ...(charged ? SPARKS.map(([cx, cy]) => ({ el: 'circle', cls: 'goldfill', cx, cy, r: SPARK_RADIUS })) : [])
    ]
  };
}
