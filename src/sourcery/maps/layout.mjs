/**
 * src/sourcery/maps/layout.mjs
 * Where a book map's printed grid meets Foundry's square grid (10.94 D4): the upright size of the stored image, the
 * resampling and padding that put the first full grid line on a multiple of the cell size, and the wall coordinates on the
 * canvas. Pure arithmetic; `CONST` is read at call time (Foundry's own door words).
 */
import { MAP_DOOR_TYPES, MAP_MIN_CELL, MAP_WALL_SEE } from './recipe.mjs';

/** Longest side of a resampled map, in pixels (the survey's size guard). */
export const BOOK_MAP_MAX_SIDE = 4096;
/** WebP quality of the encoded map (the survey's setting). */
export const BOOK_MAP_QUALITY = 0.85;
/** A leading grid offset up to this fraction of a cell is cropped rather than padded. */
const BOOK_MAP_SLIVER = 0.1;

/**
 * The size of the map as the page shows it: the stored size, swapped for a quarter turn.
 * @param {number[]} px stored `[w, h]`
 * @param {number} turn 0, 90, 180 or 270
 * @returns {number[]} `[W, H]`
 */
export function uprightPx(px, turn) {
  return turn === 90 || turn === 270 ? [px[1], px[0]] : [px[0], px[1]];
}

/** Steps 2 to 4 of D4 for one cell size. */
function lay({ W, H }, { cw, ch, ox, oy }, S) {
  const sx = S / cw;
  const sy = S / ch;
  const dw = Math.round(W * sx);
  const dh = Math.round(H * sy);
  const axis = (shift) => (shift <= BOOK_MAP_SLIVER * S
    ? { pad: 0 - Math.round(shift), cell: 0 }
    : { pad: Math.round(S - shift), cell: 1 });
  const x = axis(ox * sx);
  const y = axis(oy * sy);
  return {
    size: S, sx, sy, pad: { x: x.pad, y: y.pad }, origin: { col: x.cell, row: y.cell },
    width: x.pad + dw, height: y.pad + dh
  };
}

/**
 * The layout of one map: cell size `S`, resampling factors, padding, origin cell and file size.
 * @param {{W: number, H: number}} upright always `uprightPx(map.px, map.turn)` from the recipe
 * @param {{cw: number, ch: number, ox: number, oy: number}} grid the recipe's grid (upright frame)
 * @param {{maxSide?: number}} [opts]
 * @returns {{size: number, sx: number, sy: number, pad: {x: number, y: number}, origin: {col: number, row: number}, width: number, height: number}}
 */
export function mapLayout(upright, grid, { maxSide = BOOK_MAP_MAX_SIDE } = {}) {
  let S = Math.round(Math.max(grid.cw, grid.ch));
  let out = lay(upright, grid, S);
  const longest = o => Math.max(o.width, o.height);
  if (longest(out) > maxSide) {
    S = Math.max(MAP_MIN_CELL, Math.floor(S * maxSide / longest(out)));
    out = lay(upright, grid, S);
    while (longest(out) > maxSide && S > MAP_MIN_CELL) {
      S -= 1;
      out = lay(upright, grid, S);
    }
  }
  return out;
}

/**
 * Wall segments in squares to Foundry wall data (`c` four integers, `door`; a see-through row also
 * `sight` and `light` none, `move` left normal).
 * @param {number[][]} walls recipe walls
 * @param {{size: number, origin: {col: number, row: number}}} layout
 * @param {{sceneX: number, sceneY: number}} scene the created Scene's `dimensions.sceneX` and `sceneY`
 * @returns {{c: number[], door: number, sight?: number, light?: number}[]}
 */
export function wallData(walls, layout, { sceneX, sceneY }) {
  const { size, origin } = layout;
  const doorName = d => Object.keys(MAP_DOOR_TYPES).find(k => MAP_DOOR_TYPES[k] === d) ?? 'NONE';
  const X = g => Math.round(sceneX + (origin.col + g) * size) || 0;
  const Y = g => Math.round(sceneY + (origin.row + g) * size) || 0;
  return walls.map(([x0, y0, x1, y1, d = MAP_DOOR_TYPES.NONE, see = MAP_WALL_SEE.SOLID]) => ({
    c: [X(x0), Y(y0), X(x1), Y(y1)],
    door: CONST.WALL_DOOR_TYPES[doorName(d)],
    ...(see === MAP_WALL_SEE.THROUGH ? { sight: CONST.EDGE_SENSE_TYPES.NONE, light: CONST.EDGE_SENSE_TYPES.NONE } : {})
  }));
}
