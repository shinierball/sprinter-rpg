/**
 * What is in reach of a token: the traps and caches (Regions holding an enabled `trap` or `cache` behavior) and the door
 * walls within a distance in feet, on the token's own level. The Search window, the search settle and the passive reveals
 * share it. A token inside a Region is at distance 0; outside it, the distance is to the shape's bounds. The readers are
 * injectable so a test needs no canvas (the `readAttackFacts` precedent).
 */
import { pixelsPerUnit } from '../area/region-shapes.mjs';
import { isGeneratorActor } from '../generator/generator-config.mjs';
import { GENERATOR_LINK_BEHAVIOR_TYPE } from '../../data/rules/generator-rules.mjs';

const BEHAVIOR_TYPES = Object.freeze({ trap: 'trap', cache: 'cache' });

const listOf = (coll) => (!coll ? [] : (Array.isArray(coll.contents) ? coll.contents : Array.from(coll.values?.() ?? coll)));
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** The distance from a point to an axis-aligned box, in pixels (0 inside). */
function boxDistance(point, left, top, right, bottom) {
  const dx = Math.max(left - point.x, 0, point.x - right);
  const dy = Math.max(top - point.y, 0, point.y - bottom);
  return Math.hypot(dx, dy);
}

/** The distance from a point to a Region shape's bounds by shape type, in pixels (0 inside). */
const SHAPE_DISTANCE = Object.freeze({
  rectangle: (shape, point) => boxDistance(point, num(shape.x), num(shape.y), num(shape.x) + num(shape.width), num(shape.y) + num(shape.height)),
  circle: (shape, point) => Math.max(0, Math.hypot(point.x - num(shape.x), point.y - num(shape.y)) - num(shape.radius)),
  ellipse: (shape, point) => boxDistance(point, num(shape.x) - num(shape.radiusX), num(shape.y) - num(shape.radiusY), num(shape.x) + num(shape.radiusX), num(shape.y) + num(shape.radiusY)),
  polygon: (shape, point) => {
    const points = Array.isArray(shape.points) ? shape.points : [];
    if (points.length < 2) return Infinity;
    const xs = points.filter((_, i) => i % 2 === 0).map(num);
    const ys = points.filter((_, i) => i % 2 === 1).map(num);
    return boxDistance(point, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
  }
});

/** The distance from a point to one Region shape's bounds, in pixels. A hole or an unknown shape is unreachable. */
const shapeDistance = (shape, point) => (!shape || shape.hole === true ? Infinity : (SHAPE_DISTANCE[shape.type]?.(shape, point) ?? Infinity));

/** The distance from a point to a wall segment, in pixels. */
function segmentDistance(point, [x1, y1, x2, y2]) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSq = dx * dx + dy * dy;
  const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - x1) * dx + (point.y - y1) * dy) / lengthSq));
  return Math.hypot(point.x - (x1 + t * dx), point.y - (y1 + t * dy));
}

/** The token's centre in scene pixels. */
function defaultCentre(token) {
  const size = num(token?.parent?.grid?.size) || 100;
  return { x: num(token?.x) + (num(token?.width) || 1) * size / 2, y: num(token?.y) + (num(token?.height) || 1) * size / 2 };
}

/**
 * The centre a token would have at a position (a move's destination), in scene pixels.
 * @param {object} token a TokenDocument
 * @param {{ x?: number, y?: number }} at the top-left corner; a missing axis keeps the token's own
 */
export function centreAtPosition(token, at = {}) {
  return defaultCentre({ parent: token?.parent, width: token?.width, height: token?.height, x: at.x ?? token?.x, y: at.y ?? token?.y });
}

/** Whether a Region or wall sits on the token's level: a document with no levels is on every level. */
function onLevel(token, doc) {
  const levels = [...(doc?.levels ?? [])];
  const mine = token?.level ?? null;
  return levels.length === 0 || !mine || levels.includes(mine);
}

const DEFAULT_READERS = Object.freeze({
  regions: (scene) => listOf(scene?.regions),
  walls: (scene) => listOf(scene?.walls),
  tokens: (scene) => listOf(scene?.tokens),
  centre: defaultCentre,
  pixelsPerFoot: (scene) => pixelsPerUnit(scene)
});

/**
 * How far a token is from a wall's nearest point, in feet (Infinity when the wall has no segment or the scene no grid).
 * @param {object} token a TokenDocument
 * @param {object} wallDoc a WallDocument
 * @param {{ readers?: Partial<typeof DEFAULT_READERS> }} [options]
 */
export function distanceToWall(token, wallDoc, { readers = {} } = {}) {
  const read = { ...DEFAULT_READERS, ...readers };
  const scene = token?.parent ?? null;
  if (!scene || !Array.isArray(wallDoc?.c)) return Infinity;
  const perFoot = read.pixelsPerFoot(scene);
  return perFoot > 0 ? segmentDistance(read.centre(token), wallDoc.c.map(num)) / perFoot : Infinity;
}

/** The distance from a point to the nearest of a Region's shapes, in pixels (Infinity with none). */
const regionDistance = (region, point) => {
  const shapes = listOf(region?.shapes);
  return shapes.length ? Math.min(...shapes.map((s) => shapeDistance(s, point))) : Infinity;
};

/**
 * How far a token is from a Region's nearest shape, in feet (0 inside it; Infinity with no shape or no grid).
 * @param {object} token a TokenDocument
 * @param {object} region a RegionDocument
 * @param {{ readers?: Partial<typeof DEFAULT_READERS> }} [options]
 */
export function distanceToRegion(token, region, { readers = {} } = {}) {
  const read = { ...DEFAULT_READERS, ...readers };
  const scene = token?.parent ?? null;
  if (!scene || !region) return Infinity;
  const perFoot = read.pixelsPerFoot(scene);
  return perFoot > 0 ? regionDistance(region, read.centre(token)) / perFoot : Infinity;
}

/**
 * How far one token's centre is from another token's footprint, in feet (0 inside it; Infinity with no grid).
 * @param {object} token a TokenDocument
 * @param {object} other the TokenDocument measured to
 * @param {{ readers?: Partial<typeof DEFAULT_READERS> }} [options]
 */
function distanceToToken(token, other, { readers = {} } = {}) {
  const read = { ...DEFAULT_READERS, ...readers };
  const scene = token?.parent ?? null;
  if (!scene) return Infinity;
  const perFoot = read.pixelsPerFoot(scene);
  if (!(perFoot > 0)) return Infinity;
  const size = num(scene.grid?.size) || 100;
  const left = num(other?.x);
  const top = num(other?.y);
  return boxDistance(read.centre(token), left, top, left + (num(other?.width) || 1) * size, top + (num(other?.height) || 1) * size) / perFoot;
}

/**
 * The traps, caches and door walls within `feet` of a token.
 * @param {object} token a TokenDocument
 * @param {{ feet: number, readers?: Partial<typeof DEFAULT_READERS> }} options
 * @returns {{ traps: object[], caches: object[], doors: object[], generators: object[], switches: object[] }} `traps` and `caches` are the enabled RegionBehavior documents (`behavior.parent` is the Region); `doors` the WallDocuments with a door; `generators` the TokenDocuments of mob generators on the token's level; `switches` the enabled `generatorLink` behaviours with role `switch`
 */
export function obstaclesNear(token, { feet, readers = {} } = {}) {
  const read = { ...DEFAULT_READERS, ...readers };
  const scene = token?.parent ?? null;
  const out = { traps: [], caches: [], doors: [], generators: [], switches: [] };
  if (!scene) return out;
  const point = read.centre(token);
  const reach = Math.max(0, num(feet)) * read.pixelsPerFoot(scene);
  for (const region of read.regions(scene)) {
    if (!onLevel(token, region)) continue;
    if (!(regionDistance(region, point) <= reach)) continue;
    for (const behavior of listOf(region.behaviors)) {
      if (behavior.disabled === true) continue;
      if (behavior.type === BEHAVIOR_TYPES.trap) out.traps.push(behavior);
      else if (behavior.type === BEHAVIOR_TYPES.cache) out.caches.push(behavior);
      else if (behavior.type === GENERATOR_LINK_BEHAVIOR_TYPE && behavior.system?.role === 'switch') out.switches.push(behavior);
    }
  }
  for (const wall of read.walls(scene)) {
    if (!(num(wall.door) > 0) || !onLevel(token, wall) || !Array.isArray(wall.c)) continue;
    if (segmentDistance(point, wall.c.map(num)) <= reach) out.doors.push(wall);
  }
  for (const other of read.tokens(scene)) {
    if (other === token || !isGeneratorActor(other.actor) || (token.level && other.level && token.level !== other.level)) continue;
    if (distanceToToken(token, other, { readers }) <= Math.max(0, num(feet))) out.generators.push(other);
  }
  return out;
}
