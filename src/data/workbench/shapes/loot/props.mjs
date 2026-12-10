/**
 * src/data/workbench/shapes/loot/props.mjs
 * What the loot drawings share (10.60 section 4.2): the pair of dice of a random pick, a row of dots for charges, a star for a
 * scroll's seal and the closed paths the strike parts are written as. Pure geometry, drawing primitives and path strings.
 */
import { round1, pointText } from '../../geometry.mjs';

/** The most dots a drawing shows for charges (a wand's notches, a label's dots). */
const MAX_DOTS = 9;
const DOT_GAP = 10;
const DIE = 16;

/** The dice of a random pick: two small gold squares with a pip in each, side by side about (cx, cy). */
export function dicePair(cx, cy) {
  const y = cy - DIE / 2;
  return [cx - DIE - 3, cx + 3].flatMap((x) => [
    { el: 'rect', cls: 'goldfill', x, y, width: DIE, height: DIE, rx: 3 },
    { el: 'circle', cls: 'wood', cx: x + DIE / 2, cy: y + DIE / 2, r: 2 }
  ]);
}

/** @param {*} count a charge count @returns {number} a whole number from 0 to `MAX_DOTS` */
export const dotCount = (count) => Math.min(MAX_DOTS, Math.max(0, Math.trunc(Number(count)) || 0));

/** One dot per charge (at most nine), in a row centred on `cx` at height `y`. */
export function dotRow(count, cx, y) {
  const n = dotCount(count);
  const x0 = cx - ((n - 1) * DOT_GAP) / 2;
  return Array.from({ length: n }, (_, i) => ({ el: 'circle', cls: 'goldfill', cx: round1(x0 + i * DOT_GAP), cy: y, r: 3.5 }));
}

/** A five-pointed star of outer radius `r` centred (cx, cy), point up, as a closed path. */
export function starPath(cx, cy, r) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? r : r * 0.45;
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)];
  });
  return `M${points.map(pointText).join(' L')}Z`;
}

/** An axis-aligned rectangle as a closed path (so a strike part is one path). */
export const rectPath = (x, y, w, h) => `M${x},${y} H${x + w} V${y + h} H${x}Z`;

/**
 * The two rolls at the ends of a scroll: a wooden rounded bar each, level with the sheet's left and right edges.
 * @param {{ x: number, w: number }} sheet the parchment's left edge and width
 * @param {{ w: number, h: number, y: number }} roll one roll's width, height and top
 */
export function scrollRolls(sheet, roll) {
  return [sheet.x - roll.w, sheet.x + sheet.w].map((x) => ({ el: 'rect', cls: 'wood', x, y: roll.y, width: roll.w, height: roll.h, rx: 18 }));
}
