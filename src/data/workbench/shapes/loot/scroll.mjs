/**
 * src/data/workbench/shapes/loot/scroll.mjs
 * The scroll (10.60 section 4.2): a sheet of parchment with a roll at each end and a wax seal below. Not registered: the scroll's
 * loot kind names it as its `fallbackShape`. `random` puts a pair of dice on the parchment; `rank` stars (at most five) sit under the seal.
 */
import { dicePair, starPath, rectPath, scrollRolls } from './props.mjs';

const SHEET = Object.freeze({ x: 140, y: 120, w: 360, h: 120 });
const ROLL = Object.freeze({ w: 40, h: 136, y: 112 });
const LEFT_ROLL = Object.freeze({ x: SHEET.x - ROLL.w, y: ROLL.y, w: ROLL.w, h: ROLL.h });
const SEAL = Object.freeze({ cx: 320, cy: 250, r: 20 });
const STAR_RADIUS = 7;
const STAR_GAP = 18;
const STARS_Y = 288;
const DICE_AT = Object.freeze([230, 180]);

export const SCROLL = Object.freeze({
  id: 'scroll',
  tags: Object.freeze([]),
  /** @param {{ random?: boolean, rank?: number }} [options] */
  draw(options = {}) {
    const stars = Math.min(5, Math.max(0, Math.trunc(Number(options.rank)) || 0));
    const x0 = SEAL.cx - ((stars - 1) * STAR_GAP) / 2;
    return {
      body: scrollRolls(SHEET, ROLL),
      strike: rectPath(SHEET.x, SHEET.y, SHEET.w, SHEET.h),
      strikeCls: 'linen',
      over: [
        { el: 'circle', cls: 'goldfill', cx: SEAL.cx, cy: SEAL.cy, r: SEAL.r },
        ...Array.from({ length: stars }, (_, i) => ({ el: 'path', cls: 'goldfill', d: starPath(x0 + i * STAR_GAP, STARS_Y, STAR_RADIUS) })),
        ...(options.random ? dicePair(...DICE_AT) : [])
      ],
      edge: [[SHEET.x, SHEET.y], [SHEET.x + SHEET.w, SHEET.y]],
      drip: [[SHEET.x, SHEET.y + SHEET.h], [SHEET.x + SHEET.w, SHEET.y + SHEET.h]],
      socket: [SEAL.cx, SEAL.cy],
      grip: { ...LEFT_ROLL },
      tip: [530, 180]
    };
  }
});
