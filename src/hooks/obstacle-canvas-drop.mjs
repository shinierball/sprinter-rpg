/**
 * Dropping an item on the map: a loot item of type Trap, or any item tagged `item.trap` (a crafted trap), becomes a trap
 * Region where it lands (`placeTrapFromItem`, through the GM relay so a player's drop is written by a GM); a loot item of
 * type Box dropped by a GM becomes a cache Region holding a copy of its prize rows (`placeCacheFromItem`). Any other drop is
 * left to core. A compendium entry cannot be told apart synchronously, so only items the client already holds are taken.
 */
import { isTrapItem, requestTrapPlacement, askTrapTarget } from '../documents/obstacle/obstacle-place.mjs';
import { isBoxItem } from '../utils/obstacle/region-data.mjs';

/** The corner of the grid square under the drop point; the point itself when the canvas has no grid to snap to. */
function squareCorner(canvas, point) {
  return canvas?.grid?.getTopLeftPoint?.(point) ?? point;
}

/**
 * Place a dropped trap item.
 * @param {Canvas} canvas
 * @param {{ type?: string, uuid?: string, x?: number, y?: number }} data
 * @returns {false|undefined} false when the drop was a trap (nothing else handles it)
 */
function placeDroppedTrap(canvas, data) {
  if (data?.type !== 'Item' || !data.uuid) return undefined;
  const item = globalThis.fromUuidSync?.(data.uuid, { strict: false });
  const scene = canvas?.scene;
  if (!item || !scene || !isTrapItem(item)) return undefined;
  const point = squareCorner(canvas, { x: Number(data.x) || 0, y: Number(data.y) || 0 });
  // A targeted trap asks who it springs for first (on the dropper's own client); cancelling places nothing.
  askTrapTarget(item, scene)
    .then((onlyTarget) => (onlyTarget === null ? null : requestTrapPlacement(item, scene, point, { onlyTarget })))
    .catch((err) => console.warn('Sprinter RPG | Placing a trap failed', err));
  return false;
}

/**
 * Place a dropped box item as a cache. Only a GM places a chest: a player's drop of a box is core's (a box is the GM's template).
 * @param {Canvas} canvas
 * @param {{ type?: string, uuid?: string, x?: number, y?: number }} data
 * @returns {false|undefined} false when the drop was a box
 */
function placeDroppedCache(canvas, data) {
  if (data?.type !== 'Item' || !data.uuid) return undefined;
  const item = globalThis.fromUuidSync?.(data.uuid, { strict: false });
  const scene = canvas?.scene;
  if (!item || !scene || !isBoxItem(item) || globalThis.game?.user?.isGM !== true) return undefined;
  const point = squareCorner(canvas, { x: Number(data.x) || 0, y: Number(data.y) || 0 });
  requestTrapPlacement(item, scene, point).catch((err) => console.warn('Sprinter RPG | Placing a cache failed', err));
  return false;
}

/** `dropCanvasData`: a dropped trap item, then a dropped box item. */
const onObstacleCanvasDrop = (canvas, data) => placeDroppedTrap(canvas, data) ?? placeDroppedCache(canvas, data);

/** Register the canvas drop hook. */
export function registerObstacleCanvasDropHooks() {
  globalThis.Hooks?.on?.('dropCanvasData', onObstacleCanvasDrop);
}
