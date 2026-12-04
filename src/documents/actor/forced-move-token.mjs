/**
 * Moving a token by forced movement (core pp. 69-70): where a push or pull puts it on the scene's own grid, and the move itself
 * as the forced-movement action, which spends none of the creature's movement; Foundry animates it, stops it at walls and fires
 * the regions it crosses. Works on token documents; the geometry is
 * `src/utils/combat/forced-move-path.mjs`.
 */
import { FORCED_MOVE_ACTION } from '../../utils/combat/forced-move-action.mjs';
import { forcedMoveCentre, fitToFeet, clampToReach } from '../../utils/combat/forced-move-path.mjs';
import { FORCED_MOVE_KINDS } from '../../utils/row-kinds/forced-move.mjs';

/** The token's footprint in pixels: its centre and size on the scene's grid. */
function footprintOf(doc, grid) {
  const centre = doc.getCenterPoint();
  return { cx: centre.x, cy: centre.y, w: (Number(doc.width) || 1) * grid.size, h: (Number(doc.height) || 1) * grid.size };
}

/**
 * Where a push, pull or slide takes `tokenDoc`: the farthest snapped square along the line, no farther than `feet` by the
 * scene's own measure and inside the scene. A push or pull runs from the source; a slide goes to the picked point.
 * @param {TokenDocument} tokenDoc the token that moves
 * @param {TokenDocument|null} sourceDoc the token the push comes from or the pull goes to (a slide needs none)
 * @param {{ kind: string, feet: number, slideTo?: { cx: number, cy: number }|null, stopFeet?: number }} move `slideTo` is the
 *   picked centre, taken only within the distance plus one grid square (for snapping); `stopFeet` only lowers `feet`
 * @returns {{ x: number, y: number, feet: number, edge: boolean }|null} the new top-left, the feet it measures, and whether the
 *   scene's edge cut the move short; null with no direction, no source, a slide point out of reach, or no square to land on
 */
export function forcedMoveDestination(tokenDoc, sourceDoc, { kind, feet: asked, slideTo = null, stopFeet = 0 }) {
  const scene = tokenDoc?.parent;
  const grid = scene?.grid;
  const slide = kind === FORCED_MOVE_KINDS.slide;
  if (!scene || !grid || (!slide && (!sourceDoc || sourceDoc.parent?.id !== scene.id))) return null;
  const feet = stopFeet > 0 ? Math.min(asked, stopFeet) : asked;
  const target = footprintOf(tokenDoc, grid);
  const pxPerFoot = grid.size / grid.distance;
  const start = { cx: target.cx, cy: target.cy };
  let candidate;
  if (slide) {
    if (!slideTo || !Number.isFinite(slideTo.cx) || !Number.isFinite(slideTo.cy)) return null;
    const held = clampToReach(slideTo, start, asked * pxPerFoot + grid.size);
    if (held.cx !== slideTo.cx || held.cy !== slideTo.cy) return null;
    candidate = { cx: slideTo.cx, cy: slideTo.cy };
  } else {
    candidate = forcedMoveCentre({ kind, feet, target, source: footprintOf(sourceDoc, grid), pxPerFoot });
  }
  if (!candidate) return null;
  // `getSnappedPosition` takes and returns a top-left corner; the centre differs from it by the token's own offset.
  const off = { x: target.cx - tokenDoc.x, y: target.cy - tokenDoc.y };
  const snap = (c) => {
    const snapped = tokenDoc.getSnappedPosition({ x: c.cx - off.x, y: c.cy - off.y });
    return { cx: snapped.x + off.x, cy: snapped.y + off.y };
  };
  const rect = scene.dimensions?.sceneRect;
  const inside = rect ? (c) => c.cx >= rect.x && c.cx <= rect.x + rect.width && c.cy >= rect.y && c.cy <= rect.y + rect.height : () => true;
  const fit = fitToFeet({
    start,
    candidate,
    feet,
    stepPx: grid.size,
    snap,
    measure: (a, b) => scene.grid.measurePath([{ x: a.cx, y: a.cy }, { x: b.cx, y: b.cy }]).distance,
    inside,
    maxSteps: Math.ceil(feet / grid.distance) + 2
  });
  if (!fit) return null;
  return { x: fit.end.cx - off.x, y: fit.end.cy - off.y, feet: fit.feet, edge: !inside(snap(candidate)) };
}

/** The last of a movement's passed waypoints as a top-left point, or null. */
function lastPassed(tokenDoc) {
  const last = tokenDoc.movement?.passed?.waypoints?.at?.(-1);
  return last && Number.isFinite(Number(last.x)) && Number.isFinite(Number(last.y)) ? { x: Number(last.x), y: Number(last.y) } : null;
}

/**
 * Move the token to a top-left position with the forced-movement action: no movement is spent, Foundry stops the move at a wall
 * (unless `ignoreWalls`) and fires the regions along the path. A stopped move resolves false, so what happened is read from where
 * the token stands afterwards. v14 animates a move and its document can still hold the origin when `move` resolves, so the
 * animation is awaited first; a position that has still not changed is read from the movement's own passed waypoints, and a
 * move Foundry reports complete that left no trace counts at `plannedFeet` (it reached the destination it was given).
 * @param {TokenDocument} tokenDoc
 * @param {{ x: number, y: number }} to
 * @param {{ ignoreWalls?: boolean, plannedFeet?: number }} [options] `ignoreWalls`: pass through walls (a Rule Break the caller
 *   confirmed); `plannedFeet`: the measure of the destination
 * @returns {Promise<{ feet: number, completed: boolean }>} the feet the token travelled by the scene's own measure, and whether
 *   Foundry carried it all the way
 */
export async function moveTokenForced(tokenDoc, { x, y }, { ignoreWalls = false, plannedFeet = 0 } = {}) {
  const grid = tokenDoc.parent?.grid;
  const from = tokenDoc.getCenterPoint();
  let completed = false;
  try {
    completed = Boolean(await tokenDoc.move(
      { x, y, elevation: tokenDoc.elevation, action: FORCED_MOVE_ACTION, snapped: true },
      { autoRotate: false, showRuler: false, ...(ignoreWalls ? { constrainOptions: { ignoreWalls: true } } : {}) }
    ));
    await tokenDoc.object?.movementAnimationPromise;
  } catch (err) {
    console.error('Sprinter RPG | A forced move was refused:', err);
  }
  const measure = (a, b) => (grid ? Number(grid.measurePath([{ x: a.x, y: a.y }, { x: b.x, y: b.y }]).distance) || 0 : 0);
  let feet = measure(from, tokenDoc.getCenterPoint());
  if (!(feet > 0)) {
    const passed = lastPassed(tokenDoc);
    if (passed) feet = measure(from, tokenDoc.getCenterPoint(passed));
  }
  if (!(feet > 0) && completed) feet = Math.max(0, Number(plannedFeet) || 0);
  return { feet, completed };
}

/**
 * Whether a wall stands between the token and where a forced move wants to put it: Foundry's own test for the move, asked
 * before moving only to decide whether to ask. Foundry stops the move itself.
 * @param {TokenDocument} tokenDoc
 * @param {{ x: number, y: number }} dest the planned top-left
 * @returns {{ constrained: boolean, stop: { x: number, y: number }|null, stopFeet: number|null }|null} `stop` is Foundry's own
 *   stop (a top-left; null when no room is left) and `stopFeet` its distance; null when this client does not render the token's scene
 */
export function wallStop(tokenDoc, dest) {
  const placeable = tokenDoc?.object;
  const scene = tokenDoc?.parent;
  if (typeof placeable?.constrainMovementPath !== 'function' || !scene || scene.id !== globalThis.canvas?.scene?.id) return null;
  const body = { elevation: tokenDoc.elevation, width: tokenDoc.width, height: tokenDoc.height, depth: tokenDoc.depth, shape: tokenDoc.shape, level: tokenDoc.level };
  const here = { x: tokenDoc.x, y: tokenDoc.y, ...body };
  const [path, constrained] = placeable.constrainMovementPath(
    [here, { x: dest.x, y: dest.y, ...body, action: FORCED_MOVE_ACTION, snapped: true }],
    { preview: false, ignoreCost: true }
  );
  if (!constrained) return { constrained: false, stop: null, stopFeet: null };
  const last = path?.at(-1);
  if (!last || path.length < 2 || (last.x === here.x && last.y === here.y)) return { constrained: true, stop: null, stopFeet: null };
  // Both points are plain x/y: v14's `getCenterPoint()` carries an elevation, and a path of mixed points measures `null`.
  const centre = tokenDoc.getCenterPoint();
  const from = { x: centre.x, y: centre.y };
  const to = { x: from.x + (last.x - here.x), y: from.y + (last.y - here.y) };
  const measured = Number(scene.grid.measurePath([from, to]).distance);
  // null: the grid gave no measure; 0 is a real stop less than a foot out
  const stopFeet = Number.isFinite(measured) ? Math.floor(measured) : null;
  return { constrained: true, stop: { x: last.x, y: last.y }, stopFeet };
}
