/**
 * src/data/workbench/shapes/loot/wand.mjs
 * The wand (10.60 section 4.2): a slim shaft along the weapons' axis with a handle, a band and a star at its tip. Not registered: the
 * wand's loot kind names it as its `fallbackShape`. `charges` cuts one notch per charge (at most nine) in the shaft; `random` puts a
 * pair of dice above it.
 */
import { AXIS_Y } from '../../geometry.mjs';
import { dicePair, dotCount, starPath, rectPath } from './props.mjs';

const HALF = 8;
const SHAFT = Object.freeze({ x1: 180, x2: 500 });
const HANDLE = Object.freeze({ x: 100, y: AXIS_Y - 12, w: 80, h: 24 });
const BAND_X = 300;
const STAR = Object.freeze({ cx: 540, cy: AXIS_Y, r: 18 });
const NOTCH_FIRST = 210;
const NOTCH_GAP = 30;
const DICE_AT = Object.freeze([400, 112]);

export const WAND = Object.freeze({
  id: 'wand',
  tags: Object.freeze([]),
  /** @param {{ random?: boolean, charges?: number }} [options] */
  draw(options = {}) {
    return {
      body: [{ el: 'rect', cls: 'wood', x: HANDLE.x, y: HANDLE.y, width: HANDLE.w, height: HANDLE.h, rx: 6 }],
      strike: rectPath(SHAFT.x1, AXIS_Y - HALF, SHAFT.x2 - SHAFT.x1, HALF * 2),
      strikeCls: 'wood',
      over: [
        { el: 'rect', cls: 'goldfill', x: BAND_X - 4, y: AXIS_Y - HALF - 4, width: 8, height: HALF * 2 + 8 },
        { el: 'path', cls: 'goldfill', d: starPath(STAR.cx, STAR.cy, STAR.r) },
        ...Array.from({ length: dotCount(options.charges) }, (_, i) => {
          const x = NOTCH_FIRST + i * NOTCH_GAP;
          return { el: 'line', cls: 'wrapline', x1: x, y1: AXIS_Y - HALF, x2: x, y2: AXIS_Y + HALF };
        }),
        ...(options.random ? dicePair(...DICE_AT) : [])
      ],
      edge: [[SHAFT.x1, AXIS_Y - HALF], [SHAFT.x2, AXIS_Y - HALF]],
      drip: [[SHAFT.x1, AXIS_Y + HALF], [SHAFT.x2, AXIS_Y + HALF]],
      socket: [BAND_X, AXIS_Y],
      grip: { ...HANDLE },
      tip: [STAR.cx, STAR.cy]
    };
  }
});
