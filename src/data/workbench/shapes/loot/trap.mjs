/**
 * src/data/workbench/shapes/loot/trap.mjs
 * The trap (10.60 section 4.2): a toothed jaw trap standing open, two half-rings of teeth over a pressure plate, a chain running to a
 * stake. Not registered: the trap's loot kind names it as its `fallbackShape`. Geometry: the jaws are rings about the plate's
 * centre (320, 220), outer radius 130, inner 110, each swept from the horizontal to 30 degrees off the vertical.
 */
import { round1, pointText } from '../../geometry.mjs';

const HINGE = Object.freeze({ cx: 320, cy: 220 });
const OUTER = 130;
const INNER = 110;
/** How far each tooth reaches inside the inner edge, and how many stand on each jaw. */
const TOOTH_DEPTH = 18;
const TEETH_PER_JAW = 4;
/** The jaw's span, in degrees off the vertical: the tips stop short of the top so the trap stands open. */
const TIP_DEGREES = 30;
const BASE_DEGREES = 90;
const TOOTH_HALF_DEGREES = 4;
const PLATE = Object.freeze({ x: 250, y: 220, w: 140, h: 20 });
const STAKE = Object.freeze({ x: 305, y: 300, w: 30, h: 40 });

/** A point at `radius` and `degrees` off the vertical about the hinge; `side` -1 is the left jaw and 1 the right. */
const onRing = (radius, degrees, side) => {
  const angle = (degrees * Math.PI) / 180;
  return [round1(HINGE.cx + side * radius * Math.sin(angle)), round1(HINGE.cy - radius * Math.cos(angle))];
};

/** One jaw as a half-ring path, from its base on the horizontal up to its tip. */
function jawPath(side) {
  const sweepOut = side === -1 ? 1 : 0;
  return `M${pointText(onRing(OUTER, BASE_DEGREES, side))} A${OUTER},${OUTER} 0 0,${sweepOut} ${pointText(onRing(OUTER, TIP_DEGREES, side))} L${pointText(onRing(INNER, TIP_DEGREES, side))} A${INNER},${INNER} 0 0,${1 - sweepOut} ${pointText(onRing(INNER, BASE_DEGREES, side))}Z`;
}

/** The teeth of one jaw, base-to-tip: each a triangle on the inner edge pointing at the hinge, as `{ base: [a, b], point }`. */
function teeth(side) {
  const step = (BASE_DEGREES - TIP_DEGREES) / (TEETH_PER_JAW + 1);
  return Array.from({ length: TEETH_PER_JAW }, (_, i) => {
    const centre = BASE_DEGREES - step * (i + 1);
    return {
      base: [onRing(INNER + 1, centre + TOOTH_HALF_DEGREES, side), onRing(INNER + 1, centre - TOOTH_HALF_DEGREES, side)],
      point: onRing(INNER - TOOTH_DEPTH, centre, side)
    };
  });
}

export const TRAP = Object.freeze({
  id: 'trap',
  tags: Object.freeze([]),
  draw() {
    const left = teeth(-1);
    const right = teeth(1);
    const zigzag = (list) => list.flatMap((tooth) => [tooth.base[0], tooth.point, tooth.base[1]]);
    return {
      body: [
        { el: 'line', cls: 'wrapline', x1: HINGE.cx, y1: PLATE.y + PLATE.h, x2: HINGE.cx, y2: STAKE.y, strokeWidth: 6 },
        { el: 'rect', cls: 'wood', x: STAKE.x, y: STAKE.y, width: STAKE.w, height: STAKE.h, rx: 3 },
        { el: 'rect', cls: 'steel', x: PLATE.x, y: PLATE.y, width: PLATE.w, height: PLATE.h, rx: 4 }
      ],
      strike: `${jawPath(-1)} ${jawPath(1)}`,
      strikeCls: 'stonefill',
      over: [...left, ...right].map((tooth) => ({ el: 'path', cls: 'steel', d: `M${[...tooth.base, tooth.point].map(pointText).join(' L')}Z` })),
      // The teeth of the left jaw from its base up, then the right jaw's down: one line along every point.
      edge: [...zigzag(left), ...zigzag([...right].reverse())],
      drip: [[PLATE.x, PLATE.y + PLATE.h], [PLATE.x + PLATE.w, PLATE.y + PLATE.h]],
      socket: [HINGE.cx, PLATE.y + PLATE.h / 2],
      grip: { ...STAKE },
      tip: [HINGE.cx, 60]
    };
  }
});
