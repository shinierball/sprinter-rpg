/**
 * src/data/workbench/shapes/spell-scroll.mjs
 * The spell's fallback drawing (10.59 section 4.1): an unrolled scroll with a rune circle in the middle (strokes, no letters), a roll at
 * each end and a wax seal at the bottom right. Not registered: the spell kind names it as its `fallbackShape`, so a spell no registered
 * drawing picks (a spell that neither attacks, heals nor is an aura) is this one. `far` pushes the tip out past the right roll, `heavy`
 * draws a second ring in the rune circle, `charged` adds three mana sparks over the left roll.
 */
import { round1 } from '../geometry.mjs';
import { rectPath, scrollRolls } from './loot/props.mjs';

const SHEET = Object.freeze({ x: 150, y: 90, w: 340, h: 140 });
const ROLL = Object.freeze({ w: 40, h: 156, y: 82 });
const LEFT_ROLL = Object.freeze({ x: SHEET.x - ROLL.w, y: ROLL.y, w: ROLL.w, h: ROLL.h });
const RUNES = Object.freeze({ cx: 320, cy: 160, r: 50, points: 12 });
const SEAL = Object.freeze({ cx: 460, cy: 210, r: 16 });
const TIP = Object.freeze({ near: 530, far: 590, y: 160 });
/** The mana sparks of a spell that costs Mana: three crude dots above the left roll. */
const SPARKS = Object.freeze([[116, 62], [130, 50], [144, 64]]);
const SPARK_RADIUS = 4;

/** The twelve points of the rune circle (the edge the elements burn along), clockwise from the top. */
const runePoints = () => Array.from({ length: RUNES.points }, (_, i) => {
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / RUNES.points;
  return [round1(RUNES.cx + RUNES.r * Math.cos(angle)), round1(RUNES.cy + RUNES.r * Math.sin(angle))];
});

export const SPELL_SCROLL = Object.freeze({
  id: 'spell-scroll',
  tags: Object.freeze([]),
  /** @param {{ far?: boolean, heavy?: boolean, charged?: boolean }} [options] */
  draw(options = {}) {
    return {
      body: scrollRolls(SHEET, ROLL),
      strike: rectPath(SHEET.x, SHEET.y, SHEET.w, SHEET.h),
      strikeCls: 'linen',
      over: [
        { el: 'circle', cls: 'woodline', cx: RUNES.cx, cy: RUNES.cy, r: RUNES.r },
        ...(options.heavy ? [{ el: 'circle', cls: 'woodline', cx: RUNES.cx, cy: RUNES.cy, r: RUNES.r - 14 }] : []),
        // The rune strokes: a crossed pair through the middle and a short tick at the top.
        { el: 'line', cls: 'woodline', x1: RUNES.cx - 22, y1: RUNES.cy - 12, x2: RUNES.cx + 22, y2: RUNES.cy + 12 },
        { el: 'line', cls: 'woodline', x1: RUNES.cx - 22, y1: RUNES.cy + 12, x2: RUNES.cx + 22, y2: RUNES.cy - 12 },
        { el: 'circle', cls: 'goldfill', cx: SEAL.cx, cy: SEAL.cy, r: SEAL.r },
        ...(options.charged ? SPARKS.map(([cx, cy]) => ({ el: 'circle', cls: 'goldfill', cx, cy, r: SPARK_RADIUS })) : [])
      ],
      edge: runePoints(),
      drip: [[SHEET.x, SHEET.y + SHEET.h], [SHEET.x + SHEET.w, SHEET.y + SHEET.h]],
      socket: [SEAL.cx, SEAL.cy],
      grip: { ...LEFT_ROLL },
      tip: [options.far ? TIP.far : TIP.near, TIP.y]
    };
  }
});
