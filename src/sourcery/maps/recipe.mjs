/**
 * src/sourcery/maps/recipe.mjs
 * The map-recipe shape (`src/content/sourcery/<book>.maps.json`, 10.94 D1) and a defensive reader. Nothing in the file is
 * book text: ids, page counts, integers, a hash and wall segments in grid squares. A malformed map is dropped with one
 * problem line; a malformed wall is dropped alone.
 *
 * File: { "book", "version": 1, "maps": [ Map ] }
 * Map:  { id, hub, offset, pageHint, px: [w, h], turn, dhash, grid: { across, down, cw, ch, ox, oy }, walls?: [ Wall ] }
 * Wall: [x0, y0, x1, y1], [x0, y0, x1, y1, door] or [x0, y0, x1, y1, door, see], in squares from the grid origin; door is a
 * MAP_DOOR_TYPES value, see a MAP_WALL_SEE value (THROUGH: stops movement, not sight or light).
 */
import { BOOKS } from '../canon.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';

/** The map's page minus its hub's opening page may not exceed this (core maps are about +9 to +12, toolkit posters +31 to +132). */
const MAX_MAP_OFFSET = 999;
/** Most wall segments one map may carry; more drops the map. */
export const MAX_MAP_WALLS = 500;
/** Every key a map entry may carry; any other drops the map. */
export const MAP_KEYS = Object.freeze(['id', 'hub', 'offset', 'pageHint', 'px', 'turn', 'dhash', 'grid', 'walls']);
/** How far a page turns the stored image, degrees counter-clockwise as viewed. */
export const MAP_TURNS = Object.freeze([0, 90, 180, 270]);
/** Smallest printed cell pitch a recipe may hold: Foundry's own grid floor (`CONST.GRID_MIN_SIZE`), so a resampled cell is never below it. */
export const MAP_MIN_CELL = 20;
/** The recipe's door words, with the same numbers as Foundry's `CONST.WALL_DOOR_TYPES`. */
export const MAP_DOOR_TYPES = Object.freeze({ NONE: 0, DOOR: 1, SECRET: 2 });
/** The recipe's sixth wall element: whether sight and light pass the wall (a serving counter, a window). */
export const MAP_WALL_SEE = Object.freeze({ SOLID: 0, THROUGH: 1 });
/** Largest cell pitch a recipe may hold. */
const MAX_CELL = 1024;
/** Most squares across or down a recipe may hold. */
const MAX_SQUARES = 200;
const MIN_PX = 16;
const MAX_PX = 16384;
const MAX_PAGE_HINT = 9999;
/** A wall may stray this many squares past the map's edge. */
const WALL_MARGIN = 1;

const MAP_ID = /^dccmap\d{10}$/;
const HUB_ID = /^[a-z0-9]{16}$/;
const DHASH = /^[0-9a-f]{16}$/;
const GRID_KEYS = ['across', 'down', 'cw', 'ch', 'ox', 'oy'];
const DOOR_VALUES = Object.values(MAP_DOOR_TYPES);
const SEE_VALUES = Object.values(MAP_WALL_SEE);

const isRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);
const scalar = raw => { const v = firstScalar(raw); return typeof v === 'string' ? v.trim() : ''; };
const num = v => typeof v === 'number' && Number.isFinite(v);
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function readGrid(raw) {
  if (!isRecord(raw) || Object.keys(raw).some(k => !GRID_KEYS.includes(k)) || !GRID_KEYS.every(k => num(raw[k]))) return null;
  const { across, down, cw, ch, ox, oy } = raw;
  const ok = across > 0 && across <= MAX_SQUARES && down > 0 && down <= MAX_SQUARES
    && cw >= MAP_MIN_CELL && cw <= MAX_CELL && ch >= MAP_MIN_CELL && ch <= MAX_CELL
    && ox >= 0 && ox < cw && oy >= 0 && oy < ch;
  return ok ? { across, down, cw, ch, ox, oy } : null;
}

/** One wall, or null with the reason. */
function readWall(raw, grid) {
  if (!Array.isArray(raw) || (raw.length < 4 || raw.length > 6)) return { reason: 'not four to six numbers' };
  if (!raw.every(num)) return { reason: 'not all numbers' };
  if (raw.length >= 5 && !DOOR_VALUES.includes(raw[4])) return { reason: 'unknown door type' };
  if (raw.length === 6 && !SEE_VALUES.includes(raw[5])) return { reason: 'unknown see-through value' };
  const [x0, y0, x1, y1] = raw;
  const maxX = Math.ceil(grid.across) + WALL_MARGIN;
  const maxY = Math.ceil(grid.down) + WALL_MARGIN;
  if ([x0, x1].some(x => x < -WALL_MARGIN || x > maxX) || [y0, y1].some(y => y < -WALL_MARGIN || y > maxY)) return { reason: 'outside the map' };
  if (x0 === x1 && y0 === y1) return { reason: 'zero length' };
  return { wall: raw.length === 6 && raw[5] === MAP_WALL_SEE.SOLID ? raw.slice(0, 5) : [...raw] };
}

function readMap(raw) {
  if (!isRecord(raw)) return { problems: ['map is not an object'] };
  const id = scalar(raw.id);
  const lead = id || '?';
  const drop = why => ({ problems: [`${lead}: map dropped, ${why}`] });
  if (!MAP_ID.test(id)) return drop('id must be dccmap and ten digits');
  const stray = Object.keys(raw).find(k => !MAP_KEYS.includes(k));
  if (stray) return drop(`unknown key ${stray.slice(0, 24)}`);
  const hub = scalar(raw.hub);
  if (!HUB_ID.test(hub)) return drop('hub must be 16 of a-z0-9');
  if (!int(raw.offset, -MAX_MAP_OFFSET, MAX_MAP_OFFSET)) return drop('offset must be a whole number within 999');
  if (!int(raw.pageHint, 1, MAX_PAGE_HINT)) return drop('pageHint must be a page number');
  const px = raw.px;
  if (!Array.isArray(px) || px.length !== 2 || !px.every(v => int(v, MIN_PX, MAX_PX))) return drop('px must be two whole numbers');
  if (!MAP_TURNS.includes(raw.turn)) return drop('turn must be 0, 90, 180 or 270');
  const dhash = typeof raw.dhash === 'string' ? raw.dhash : '';
  if (!DHASH.test(dhash)) return drop('dhash must be 16 hex characters');
  const grid = readGrid(raw.grid);
  if (!grid) return drop('grid malformed');
  const map = { id, hub, offset: raw.offset, pageHint: raw.pageHint, px: [...px], turn: raw.turn, dhash, grid };
  const problems = [];
  if (raw.walls !== undefined) {
    if (!Array.isArray(raw.walls) || raw.walls.length > MAX_MAP_WALLS) return drop('walls must be a list of at most 500');
    map.walls = [];
    raw.walls.forEach((w, i) => {
      const r = readWall(w, grid);
      if (r.wall) map.walls.push(r.wall);
      else problems.push(`${id}: wall ${i} dropped, ${r.reason}`);
    });
  }
  return { map, problems };
}

/**
 * Sanitise a maps file. Duplicate map ids keep the first.
 * @param {*} raw the parsed JSON
 * @returns {{ book: string, maps: object[], problems: string[] }}
 */
export function readMapsFile(raw) {
  const problems = [];
  const book = isRecord(raw) ? scalar(raw.book).slice(0, 64) : '';
  let list = [];
  if (!isRecord(raw) || !Array.isArray(raw.maps)) problems.push('maps file has no maps array');
  else if (!BOOKS.some(b => b.id === book)) problems.push('maps file names an unknown book');
  else if (raw.version !== 1) problems.push('maps file version is not 1');
  else list = raw.maps;
  const maps = [];
  const seen = new Set();
  for (const r of list) {
    const res = readMap(r);
    problems.push(...res.problems);
    if (!res.map) continue;
    if (seen.has(res.map.id)) { problems.push(`${res.map.id}: duplicate map id ignored`); continue; }
    seen.add(res.map.id);
    maps.push(res.map);
  }
  return { book, maps, problems };
}
