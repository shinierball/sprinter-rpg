/**
 * Where a generator's spawns stand (10.99 D4.2): inside the generator's named spawn zone while the zone has free room, the rest
 * (and every spawn when there is no such zone) on the free cells nearest the anchor, spiralling out. Every token already on the
 * scene is a footprint nothing may overlap. Pure over the scene's documents; writes nothing.
 */
import { sceneSpawnZones, zonePoints, regionHoldsPoint } from '../hub/spawn-zone.mjs';
import { formationPoints } from '../../utils/hub/formation.mjs';

const listOf = (coll) => (!coll ? [] : (Array.isArray(coll.contents) ? coll.contents : Array.from(coll.values?.() ?? coll)));
const squares = (width) => Math.max(1, Math.ceil(Number(width) || 1));

/** Whether two footprints (top-left pixel, width in squares) share a cell, in a grid of `grid` pixels. */
function overlap(a, b, grid) {
  const size = (n) => n * grid;
  return a.x < b.x + size(b.size) && b.x < a.x + size(a.size) && a.y < b.y + size(b.size) && b.y < a.y + size(a.size);
}

/** The footprints of every token on the scene. */
function sceneFootprints(scene) {
  return listOf(scene?.tokens).map((token) => ({ x: Number(token.x) || 0, y: Number(token.y) || 0, size: squares(token.width) }));
}

/** The pixel centre of a token's footprint, the anchor a generator's spawns form up around. */
export function tokenCentre(token, grid) {
  return { x: (Number(token?.x) || 0) + (squares(token?.width) * grid) / 2, y: (Number(token?.y) || 0) + (squares(token?.height ?? token?.width) * grid) / 2 };
}

/**
 * @param {object} scene
 * @param {{ anchor: { x: number, y: number }, zone?: string, widths: number[] }} where `widths` in grid squares, one per spawn
 * @returns {Array<{ x: number, y: number }>} the top-left pixel of each spawn, in the order of `widths`
 */
export function spawnPoints(scene, { anchor, zone = '', widths }) {
  const grid = Number(scene?.grid?.size) || Number(globalThis.canvas?.grid?.size) || 0;
  const sizes = widths.map(squares);
  const taken = sceneFootprints(scene);
  const points = new Array(sizes.length).fill(null);
  const region = zone ? sceneSpawnZones(scene)[zone] : null;
  if (region && grid > 0) {
    zonePoints(region, sizes, grid, taken).forEach((spot, i) => {
      if (!spot) return;
      const footprint = { ...spot, size: sizes[i] };
      const middle = { x: spot.x + (sizes[i] * grid) / 2, y: spot.y + (sizes[i] * grid) / 2 };
      // A cell the zone could not hold (zonePoints spills the surplus beside its centre) or one a token already stands on falls through;
      // zonePoints is given `taken` so it offers the zone's free cells first
      if (!regionHoldsPoint(region, middle) || taken.some((other) => overlap(footprint, other, grid))) return;
      points[i] = spot;
      taken.push(footprint);
    });
  }
  const loose = sizes.map((size, i) => (points[i] ? -1 : i)).filter((i) => i >= 0);
  const spiral = formationPoints(anchor, loose.map((i) => sizes[i]), grid, taken);
  loose.forEach((i, k) => { points[i] = spiral[k]; });
  return points;
}
