/**
 * src/data/workbench/shapes/loot/bottle.mjs
 * The bottle (10.60 section 4.2): a round flask with a cork, drawn for the consumable and the potion. Not registered: the loot kinds
 * name it as their `fallbackShape` (and 10.58c3 registers a second shape over the same `draw` for drinks on gear). Geometry from the
 * design's table: the flask is a circle centred (320, 200) of radius 110, the liquid its lower two thirds.
 *
 * What a draft changes (`options`, from the loot kinds' `drawOptions`): `random` puts a pair of dice on the label, `charges` a row
 * of dots under it (the count, at most `MAX_DOTS`) and `potion` a skull sticker (the Potion Sickness reminder).
 */
import { round1 } from '../../geometry.mjs';

const FLASK = Object.freeze({ cx: 320, cy: 200, r: 110 });
/** The liquid's surface: the chord of the flask 30 above its centre (the lower two thirds of the flask's height lie below it). */
const SURFACE_Y = 170;
const SURFACE = Object.freeze([[215, SURFACE_Y], [425, SURFACE_Y]]);
const NECK = Object.freeze({ x: 295, y: 50, w: 50, h: 45 });
/** The lip: where the neck meets the cork. */
const LIP = Object.freeze([[290, 50], [350, 50]]);
const CORK = Object.freeze({ x: 295, y: 20, w: 50, h: 30 });
const LABEL = Object.freeze({ cx: 320, cy: 230, w: 80, h: 30 });
/** The most dots a label draws for a wand's or a potion's charges. */
const MAX_DOTS = 9;
const DOT_GAP = 10;
const DIE = 16;
const SKULL = Object.freeze({ cx: 385, cy: 262, r: 13 });

/** The liquid: a chord at the surface and the flask's lower arc. */
const LIQUID = `M${SURFACE[0].join(',')} L${SURFACE[1].join(',')} A${FLASK.r},${FLASK.r} 0 1,1 ${SURFACE[0].join(',')}Z`;

/** The dice of a random pick: two small gold squares, pips in each. */
function dice() {
  const y = LABEL.cy - DIE / 2;
  return [LABEL.cx - DIE - 3, LABEL.cx + 3].flatMap((x) => [
    { el: 'rect', cls: 'goldfill', x, y, width: DIE, height: DIE, rx: 3 },
    { el: 'circle', cls: 'wood', cx: x + DIE / 2, cy: y + DIE / 2, r: 2 }
  ]);
}

/** One dot per charge (at most nine), in a row centred under the label. */
function chargeDots(count) {
  const n = Math.min(MAX_DOTS, Math.max(0, Math.trunc(Number(count)) || 0));
  const x0 = LABEL.cx - ((n - 1) * DOT_GAP) / 2;
  return Array.from({ length: n }, (_, i) => ({ el: 'circle', cls: 'goldfill', cx: round1(x0 + i * DOT_GAP), cy: LABEL.cy + LABEL.h / 2 + 12, r: 3.5 }));
}

/** The skull sticker of a potion. */
function skull() {
  return [
    { el: 'circle', cls: 'stonefill', cx: SKULL.cx, cy: SKULL.cy, r: SKULL.r },
    { el: 'circle', cls: 'wood', cx: SKULL.cx - 5, cy: SKULL.cy - 2, r: 3 },
    { el: 'circle', cls: 'wood', cx: SKULL.cx + 5, cy: SKULL.cy - 2, r: 3 },
    { el: 'rect', cls: 'wood', x: SKULL.cx - 4, y: SKULL.cy + 5, width: 8, height: 4, rx: 1 }
  ];
}

export const BOTTLE = Object.freeze({
  id: 'bottle',
  tags: Object.freeze([]),
  /** @param {{ random?: boolean, charges?: number, potion?: boolean }} [options] */
  draw(options = {}) {
    return {
      body: [
        { el: 'circle', cls: 'glass', cx: FLASK.cx, cy: FLASK.cy, r: FLASK.r },
        { el: 'rect', cls: 'glass', x: NECK.x, y: NECK.y, width: NECK.w, height: NECK.h },
        { el: 'rect', cls: 'linen', x: LABEL.cx - LABEL.w / 2, y: LABEL.cy - LABEL.h / 2, width: LABEL.w, height: LABEL.h, rx: 3 },
        { el: 'rect', cls: 'wood', x: CORK.x, y: CORK.y, width: CORK.w, height: CORK.h, rx: 4 }
      ],
      strike: LIQUID,
      strikeCls: 'liquid',
      over: [...(options.random ? dice() : []), ...(options.charges > 0 ? chargeDots(options.charges) : []), ...(options.potion ? skull() : [])],
      edge: SURFACE.map((point) => [...point]),
      drip: LIP.map((point) => [...point]),
      socket: [LABEL.cx, LABEL.cy],
      grip: { ...CORK },
      tip: [FLASK.cx, 0]
    };
  }
});
