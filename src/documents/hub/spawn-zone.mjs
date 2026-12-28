/**
 * src/documents/hub/spawn-zone.mjs
 * Spawn zones (10.78f, D9): the scene's Regions that carry a `spawnZone` behavior, by key, and the grid cells inside one for a
 * fight's tokens to stand on. A cell counts when the centre of the token's footprint is inside the Region (the rule Foundry
 * uses for a token). The nearest cells to the Region's centre fill first; tokens beyond the cells form up around the centre.
 */
import { SPAWN_ZONE_BEHAVIOR_TYPE } from '../../models/region-behaviors/spawn-zone-behavior.mjs';
import { formationPoints } from '../../utils/hub/formation.mjs';

const listOf = (coll) => (!coll ? [] : (Array.isArray(coll.contents) ? coll.contents : Array.from(coll.values?.() ?? coll)));

/** The Regions of a scene that are named spawn zones. @param {object} scene @returns {Record<string, object>} RegionDocuments by key (the first of a key wins) */
export function sceneSpawnZones(scene) {
  const zones = {};
  for (const region of listOf(scene?.regions)) {
    for (const behavior of listOf(region?.behaviors)) {
      if (behavior?.type !== SPAWN_ZONE_BEHAVIOR_TYPE || behavior.disabled === true) continue;
      const key = String(behavior.system?.key ?? '').trim();
      if (key && !Object.hasOwn(zones, key)) zones[key] = region;
    }
  }
  return zones;
}

/** The polygons of a Region as flat point lists `[x0, y0, x1, y1, …]`. */
const polygonsOf = (region) => listOf(region?.polygons).map((p) => (Array.isArray(p) ? p : (p?.points ?? []))).filter((points) => points.length >= 6);

/** Even-odd containment across every polygon (a hole is a polygon inside another). */
function insidePolygons(point, polygons) {
  let inside = false;
  for (const points of polygons) {
    for (let i = 0, j = points.length - 2; i < points.length; j = i, i += 2) {
      const [ax, ay, bx, by] = [points[i], points[i + 1], points[j], points[j + 1]];
      if ((ay > point.y) !== (by > point.y) && point.x < ((bx - ax) * (point.y - ay)) / (by - ay) + ax) inside = !inside;
    }
  }
  return inside;
}

/** Whether a point (pixels) is inside a Region's shapes, holes left out. @param {object} region a RegionDocument @param {{ x: number, y: number }} point */
export function regionHoldsPoint(region, point) {
  return insidePolygons(point, polygonsOf(region));
}

/**
 * @param {object} region a RegionDocument (its `polygons` are the shapes after holes and walls are applied)
 * @param {number[]} sizes each token's width in grid squares, in placement order
 * @param {number} gridSize the scene's grid size in pixels
 * @param {Array<{ x: number, y: number, size: number }>} [occupied] footprints already standing (top-left pixel, width in squares): their cells are not offered, so a zone with free cells is filled before anything spills
 * @returns {Array<{ x: number, y: number }>} the top-left pixel of each token, multiples of the grid size, no two footprints overlapping; empty when the Region has no area
 */
export function zonePoints(region, sizes, gridSize, occupied = []) {
  const grid = Number(gridSize);
  const polygons = polygonsOf(region);
  const widths = (Array.isArray(sizes) ? sizes : []).map((s) => Math.max(1, Math.ceil(Number(s) || 1)));
  if (!(grid > 0) || !polygons.length || !widths.length) return [];
  const xs = polygons.flatMap((p) => p.filter((_, i) => i % 2 === 0));
  const ys = polygons.flatMap((p) => p.filter((_, i) => i % 2 === 1));
  const centre = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const [col0, col1] = [Math.floor(Math.min(...xs) / grid), Math.ceil(Math.max(...xs) / grid)];
  const [row0, row1] = [Math.floor(Math.min(...ys) / grid), Math.ceil(Math.max(...ys) / grid)];
  const taken = new Set();
  const blocked = [];
  for (const other of Array.isArray(occupied) ? occupied : []) {
    const size = Math.max(1, Math.ceil(Number(other?.size) || 1));
    const [first, last] = [Math.floor((Number(other?.x) || 0) / grid), Math.ceil(((Number(other?.x) || 0) + size * grid) / grid)];
    const [top, bottom] = [Math.floor((Number(other?.y) || 0) / grid), Math.ceil(((Number(other?.y) || 0) + size * grid) / grid)];
    for (let c = first; c < last; c += 1) for (let r = top; r < bottom; r += 1) taken.add(`${c},${r}`);
    blocked.push({ x: Number(other?.x) || 0, y: Number(other?.y) || 0, size });
  }
  const out = new Array(widths.length).fill(null);
  widths.forEach((n, index) => {
    let best = null;
    for (let col = col0; col < col1; col += 1) {
      for (let row = row0; row < row1; row += 1) {
        const middle = { x: (col + n / 2) * grid, y: (row + n / 2) * grid };
        if (!insidePolygons(middle, polygons)) continue;
        let free = true;
        for (let c = 0; c < n && free; c += 1) for (let r = 0; r < n; r += 1) if (taken.has(`${col + c},${row + r}`)) { free = false; break; }
        if (!free) continue;
        const away = Math.hypot(middle.x - centre.x, middle.y - centre.y);
        if (!best || away < best.away) best = { col, row, away };
      }
    }
    if (!best) return;
    for (let c = 0; c < n; c += 1) for (let r = 0; r < n; r += 1) taken.add(`${best.col + c},${best.row + r}`);
    blocked.push({ x: best.col * grid, y: best.row * grid, size: n });
    out[index] = { x: best.col * grid, y: best.row * grid };
  });
  const surplus = widths.map((n, i) => (out[i] ? null : i)).filter((i) => i !== null);
  if (surplus.length) {
    const spill = formationPoints(centre, surplus.map((i) => widths[i]), grid, blocked);
    surplus.forEach((i, k) => { out[i] = spill[k]; });
  }
  return out;
}
