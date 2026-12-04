/**
 * The geometry of forced movement (core pp. 69-70), pure: no Foundry document or canvas. A push takes the target farther from
 * the source along the line of their centres, a pull draws it closer and stops where the two footprints touch. Distances come
 * in as feet and a pixels-per-foot scale; snapping and measuring are injected by the caller (the scene's own grid).
 */
import { FORCED_MOVE_KINDS } from '../row-kinds/forced-move.mjs';

/**
 * @typedef {{ cx: number, cy: number }} Centre
 * @typedef {{ cx: number, cy: number, w: number, h: number }} Footprint a token's centre and size in pixels
 */

/**
 * Where a push or pull puts the target's centre. A slide has no direction of its own (its destination is picked), so it, a missing
 * source and two centres on one point give null.
 * @param {{ kind: string, feet: number, target: Footprint, source: Footprint|null, pxPerFoot: number }} p
 * @returns {Centre|null}
 */
export function forcedMoveCentre({ kind, feet, target, source, pxPerFoot }) {
  if (kind !== FORCED_MOVE_KINDS.push && kind !== FORCED_MOVE_KINDS.pull) return null;
  if (!source || !(feet > 0) || !(pxPerFoot > 0)) return null;
  const dx = target.cx - source.cx;
  const dy = target.cy - source.cy;
  const gap = Math.hypot(dx, dy);
  if (gap === 0) return null;
  const ux = dx / gap;
  const uy = dy / gap;
  const reach = feet * pxPerFoot;
  if (kind === FORCED_MOVE_KINDS.push) return { cx: target.cx + ux * reach, cy: target.cy + uy * reach };
  // The centre gap at which the two footprints meet along the line; a zero component has no wall to meet.
  const touches = [];
  if (Math.abs(ux) > 1e-9) touches.push(((target.w + source.w) / 2) / Math.abs(ux));
  if (Math.abs(uy) > 1e-9) touches.push(((target.h + source.h) / 2) / Math.abs(uy));
  const touch = Math.min(...touches);
  const travel = Math.min(reach, Math.max(0, gap - touch));
  return { cx: target.cx - ux * travel, cy: target.cy - uy * travel };
}

/**
 * The farthest snapped square along the line from `start` to `candidate` that is inside the scene and no farther than `feet`
 * by the scene's own measure: the candidate itself, else one grid size back at a time.
 * @param {{ start: Centre, candidate: Centre, feet: number, stepPx: number, snap: (c: Centre) => Centre, measure: (a: Centre, b: Centre) => number, inside?: (c: Centre) => boolean, maxSteps: number }} p
 * @returns {{ end: Centre, feet: number }|null} null when no square on the line is both allowed and away from the start
 */
export function fitToFeet({ start, candidate, feet, stepPx, snap, measure, inside = () => true, maxSteps }) {
  const dx = candidate.cx - start.cx;
  const dy = candidate.cy - start.cy;
  const length = Math.hypot(dx, dy);
  if (length === 0 || !(stepPx > 0)) return null;
  for (let step = 0; step <= maxSteps; step++) {
    const back = step * stepPx;
    if (back >= length) return null;
    const along = (length - back) / length;
    const end = snap({ cx: start.cx + dx * along, cy: start.cy + dy * along });
    const used = measure(start, end);
    if (!inside(end) || used > feet) continue;
    if (end.cx === start.cx && end.cy === start.cy) return null;
    return { end, feet: used };
  }
  return null;
}

/**
 * A point held within `maxPx` of `from`: itself when it is inside, else the point on the line to it at exactly that reach.
 * @param {Centre} point
 * @param {Centre} from
 * @param {number} maxPx
 * @returns {Centre}
 */
export function clampToReach(point, from, maxPx) {
  const dx = point.cx - from.cx;
  const dy = point.cy - from.cy;
  const length = Math.hypot(dx, dy);
  if (!(length > maxPx)) return { cx: point.cx, cy: point.cy };
  return { cx: from.cx + (dx / length) * maxPx, cy: from.cy + (dy / length) * maxPx };
}
