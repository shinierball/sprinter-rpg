/**
 * src/sourcery/maps/image-ops.mjs
 * Pure helpers for taking a map picture out of a pdf.js page (10.94 D3): the image paints of an operator list with the
 * matrix in force, which paint is the map, how the page turns it, the canvas matrix that draws it upright, and the
 * fingerprint that confirms it. pdf.js's `OPS` table is passed in; nothing here imports pdf.js or touches a DOM.
 */
import { uprightPx } from './layout.mjs';

/** A map's box may overhang the page by this many points (a poster bleeds 1 pt; the core spread background bleeds 50). */
export const MAP_BLEED_PT = 4;
/** A turn matrix's off-axis terms may be this fraction of its largest term. */
const TURN_TOLERANCE = 1e-6;
/** The fingerprint's thumbnail: 9 columns by 8 rows, 8 comparisons a row, 64 bits. */
const HASH_COLS = 9;
const HASH_ROWS = 8;
const HEX_DIGITS = ((HASH_COLS - 1) * HASH_ROWS) / 4;
/** Luma weights (per thousand) of R, G and B. */
const LUMA = Object.freeze([299, 587, 114]);
const LUMA_DIVISOR = 1000;
const QUARTER = 90;
const FULL_TURN = 360;
const IDENTITY = Object.freeze([1, 0, 0, 1, 0, 0]);

/** pdf.js `Util.transform(m1, m2)`: the matrix that applies m2 first, then m1. */
const multiply = (m1, m2) => [
  m1[0] * m2[0] + m1[2] * m2[1], m1[1] * m2[0] + m1[3] * m2[1],
  m1[0] * m2[2] + m1[2] * m2[3], m1[1] * m2[2] + m1[3] * m2[3],
  m1[0] * m2[4] + m1[2] * m2[5] + m1[4], m1[1] * m2[4] + m1[3] * m2[5] + m1[5]
];
/** The matrix that applies `first`, then `second`. */
const then = (first, second) => multiply(second, first);
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/**
 * Every `paintImageXObject` of an operator list with the matrix in force.
 * @param {{fnArray: number[], argsArray: Array}} opList
 * @param {object} OPS pdf.js's `OPS` table
 * @returns {{objId: string, w: number, h: number, ctm: number[]}[]}
 */
export function imagePaints(opList, OPS) {
  const paints = [];
  const stack = [];
  let ctm = [...IDENTITY];
  const { fnArray = [], argsArray = [] } = opList ?? {};
  fnArray.forEach((fn, i) => {
    const args = argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) { if (stack.length) ctm = stack.pop(); }
    else if (fn === OPS.transform) ctm = multiply(ctm, args);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); if (args?.[0]) ctm = multiply(ctm, args[0]); }
    else if (fn === OPS.paintFormXObjectEnd) { if (stack.length) ctm = stack.pop(); }
    else if (fn === OPS.paintImageXObject) paints.push({ objId: args[0], w: args[1], h: args[2], ctm: [...ctm] });
  });
  return paints;
}

/** The page-space bounding box of a paint's unit square. */
function boxOf(ctm) {
  const pts = [apply(ctm, 0, 0), apply(ctm, 1, 0), apply(ctm, 0, 1), apply(ctm, 1, 1)];
  const xs = pts.map(p => p[0]);
  const ys = pts.map(p => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/**
 * The paint whose box lies on the page (within `MAP_BLEED_PT`) and, when `px` is given, whose stored size equals it; the
 * largest such area wins.
 * @param {object[]} paints
 * @param {number[]} view the page's `[x0, y0, x1, y1]`
 * @param {number[]|null} [px]
 * @returns {object|null}
 */
export function pickMapImage(paints, view, px = null) {
  let best = null;
  let bestArea = -1;
  for (const p of paints) {
    if (px && (p.w !== px[0] || p.h !== px[1])) continue;
    const b = boxOf(p.ctm);
    const on = b.x0 >= view[0] - MAP_BLEED_PT && b.y0 >= view[1] - MAP_BLEED_PT && b.x1 <= view[2] + MAP_BLEED_PT && b.y1 <= view[3] + MAP_BLEED_PT;
    if (!on) continue;
    const area = (b.x1 - b.x0) * (b.y1 - b.y0);
    if (area > bestArea) { best = p; bestArea = area; }
  }
  return best;
}

/**
 * How far the page turns the stored image, counter-clockwise as viewed.
 * @param {{ctm: number[]}} paint
 * @returns {0|90|180|270|null} null when the matrix mirrors or is not a quarter turn
 */
export function paintTurn(paint) {
  const [a, b, c, d] = paint.ctm;
  if (a * d - b * c <= 0) return null;
  const turn = ((Math.round(Math.atan2(b, a) * 180 / Math.PI / QUARTER) * QUARTER) % FULL_TURN + FULL_TURN) % FULL_TURN;
  const eps = TURN_TOLERANCE * Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d));
  const near0 = v => Math.abs(v) <= eps;
  const ok = turn === 0 ? near0(b) && near0(c)
    : turn === 180 ? near0(b) && near0(c)
      : near0(a) && near0(d);
  return ok ? turn : null;
}

/**
 * The canvas matrix that draws the stored image upright, unmirrored, resampled and shifted by the layout.
 * @param {{w: number, h: number, ctm: number[]}} paint
 * @param {number[]} view the page's `[x0, y0, x1, y1]`
 * @param {{sx: number, sy: number, pad: {x: number, y: number}}} layout
 * @returns {number[]} `[a, b, c, d, e, f]`
 */
export function mapDrawMatrix(paint, view, layout) {
  const turn = paintTurn(paint);
  if (turn === null) throw new RangeError('The map paint is mirrored or not a quarter turn');
  const [U, V] = uprightPx([paint.w, paint.h], turn);
  const toUnit = [1 / paint.w, 0, 0, -1 / paint.h, 0, 1];
  const flip = [1, 0, 0, -1, -view[0], view[3]];
  const onPage = then(then(toUnit, paint.ctm), flip);
  const box = boxOf(multiply(flip, paint.ctm));
  const toBox = [U / (box.x1 - box.x0), 0, 0, V / (box.y1 - box.y0), 0, 0];
  const origin = [1, 0, 0, 1, -box.x0, -box.y0];
  const resample = [layout.sx, 0, 0, layout.sy, layout.pad.x, layout.pad.y];
  return then(then(then(onPage, origin), toBox), resample);
}

/**
 * 64-bit difference hash of stored pixels.
 * @param {ArrayLike<number>} data grey, RGB or RGBA bytes, row-major
 * @param {number} width
 * @param {number} height
 * @param {number} channels 1, 3 or 4
 * @returns {string} 16 hex characters
 */
export function dhash64(data, width, height, channels) {
  const luma = (x, y) => {
    const at = (y * width + x) * channels;
    if (channels < 3) return data[at];
    return (LUMA[0] * data[at] + LUMA[1] * data[at + 1] + LUMA[2] * data[at + 2]) / LUMA_DIVISOR;
  };
  const cell = (i, j) => {
    const x0 = Math.floor(i * width / HASH_COLS);
    const x1 = Math.max(x0 + 1, Math.floor((i + 1) * width / HASH_COLS));
    const y0 = Math.floor(j * height / HASH_ROWS);
    const y1 = Math.max(y0 + 1, Math.floor((j + 1) * height / HASH_ROWS));
    let sum = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += luma(x, y);
    return sum / ((x1 - x0) * (y1 - y0));
  };
  let bits = 0n;
  for (let j = 0; j < HASH_ROWS; j++) {
    for (let i = 0; i < HASH_COLS - 1; i++) bits = (bits << 1n) | (cell(i, j) < cell(i + 1, j) ? 1n : 0n);
  }
  return bits.toString(16).padStart(HEX_DIGITS, '0');
}

/**
 * Number of differing bits between two fingerprints.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function hammingHex(a, b) {
  let x = BigInt(`0x${a}`) ^ BigInt(`0x${b}`);
  let n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
}
