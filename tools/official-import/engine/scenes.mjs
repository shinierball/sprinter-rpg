/**
 * tools/official-import/engine/scenes.mjs
 * PLAN 17.4 (design D6). Scenes from the official modules, pure against an injected `io`: which official scene
 * each of our book maps takes (`planOfficialScenes`, the D6.2 states), the Scene's create data (`officialSceneData`, D6.3),
 * the walls (D6.4: the publisher's where they drew any, ours carried onto their picture through `registeredPoint`, none
 * otherwise) and the write (`writeOfficialScenes`). The picture is the module's own file, by reference (D6.1); no tokens (D6.5).
 * The Foundry side is foundry/scenes-io.mjs; the window is foundry/importer-app.mjs.
 */
import { bookMapSceneData } from '#system/src/sourcery/maps/scene-data.mjs';
import { wallData } from '#system/src/sourcery/maps/layout.mjs';
import { ownsSrc } from '#system/src/sourcery/maps/plan.mjs';
import { nameHash, registeredPoint } from './match.mjs';

/** Most wall segments one official scene may carry (the largest has far fewer). */
const MAX_OFFICIAL_WALLS = 2000;
/** Wall fields that are never copied from the publisher's walls (a new `_id` is made; their flags hold nothing we read). */
const DROPPED_WALL_FIELDS = Object.freeze(['_id', '_stats', 'flags', 'sort']);
const SCENE_PACK_TYPE = 'Scene';

/** The states of the plan and of the write, with the words the window shows. */
export const SCENE_STATES = Object.freeze({
  made: 'made',
  upgraded: 'upgraded',
  repointed: 'picture re-pointed',
  kept: 'kept',
  'kept-tokens': 'kept (tokens placed)',
  'missing-art': 'picture missing',
  'bad-art': 'picture path refused',
  'not-in-bundle': 'not in the bundle',
  'no-map': 'no map recipe',
  failed: 'failed',
});

/** The scene's own placeables an upgrade does not move (Scene embedded collections of Foundry 14), with their singular and plural. */
const PLACED_KINDS = Object.freeze([
  ['lights', 'light', 'lights'],
  ['sounds', 'sound', 'sounds'],
  ['notes', 'note', 'notes'],
  ['drawings', 'drawing', 'drawings'],
  ['tiles', 'tile', 'tiles'],
  ['regions', 'region', 'regions'],
]);

/** "3 lights and 2 drawings stay where they are; they fit the old picture", or '' when the scene holds none of them. */
function placedNote(placed) {
  const counted = PLACED_KINDS.map(([key, one, many]) => [placed?.[key], one, many]).filter(([n]) => posInt(n));
  const parts = counted.map(([n, one, many]) => `${n} ${n === 1 ? one : many}`);
  if (!parts.length) return '';
  if (counted.length === 1 && counted[0][0] === 1) return `${parts[0]} stays where it is; it fits the old picture`;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0];
  return `${list} stay where they are; they fit the old picture`;
}

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const posInt = (v) => Number.isInteger(v) && v > 0;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * The official Scene of a match entry: by `_id` in the scenes packs of its module, else by name hash (a module update that
 * changed the `_id`).
 * @param {{ packs?: Record<string, { type: string, docs: object[] }> }} bundle
 * @param {{ module: string, scene: string, nameHash: string }} match
 * @returns {{ doc: object, by: 'id'|'name' }|null}
 */
export function findOfficialScene(bundle, match) {
  const docs = Object.entries(bundle?.packs ?? {})
    .filter(([key, pack]) => pack?.type === SCENE_PACK_TYPE && key.startsWith(`${match.module}.`))
    .flatMap(([, pack]) => pack.docs ?? []);
  const byId = docs.find((d) => d?._id === match.scene);
  if (byId) return { doc: byId, by: 'id' };
  const byName = docs.filter((d) => typeof d?.name === 'string' && nameHash(d.name) === match.nameHash);
  return byName.length === 1 ? { doc: byName[0], by: 'name' } : null;
}

/**
 * The picture path of an official scene, or null unless it is a file of the matching module: `modules/<module>/…` with no `..`
 * and no scheme (a remote picture is never referenced).
 */
export function officialArtPath(doc, module) {
  const src = doc?.levels?.[0]?.background?.src;
  if (typeof src !== 'string' || !src.startsWith(`modules/${module}/`) || src.split(/[/\\]/).includes('..') || src.length > 1024) return null;
  return src;
}

/** The geometry of an official scene (their picture's own pixels, grid baked in, their padding and grid line style), or null. */
export function officialGeometry(doc) {
  const size = doc?.grid?.size;
  if (!posInt(doc?.width) || !posInt(doc?.height) || !posInt(size)) return null;
  const out = { width: doc.width, height: doc.height, size, padding: finite(doc.padding) && doc.padding >= 0 && doc.padding < 1 ? doc.padding : 0.25 };
  if (typeof doc.grid?.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(doc.grid.color)) out.color = doc.grid.color;
  if (finite(doc.grid?.alpha) && doc.grid.alpha >= 0 && doc.grid.alpha <= 1) out.alpha = doc.grid.alpha;
  return out;
}

/**
 * The publisher's walls as create data: every stored field but the dropped ones, `c` four numbers (D6.4).
 * @param {object[]} walls the scene's `walls`
 * @returns {object[]}
 */
export function officialWalls(walls) {
  const out = [];
  for (const w of Array.isArray(walls) ? walls : []) {
    if (!isObject(w) || !Array.isArray(w.c) || w.c.length !== 4 || !w.c.every(finite)) continue;
    const data = {};
    for (const [k, v] of Object.entries(w)) if (!DROPPED_WALL_FIELDS.includes(k)) data[k] = v;
    data.c = [...w.c];
    out.push(data);
    if (out.length >= MAX_OFFICIAL_WALLS) break;
  }
  return out;
}

/**
 * Our recipe walls (squares of our printed grid) carried onto the official picture: each endpoint through `registeredPoint`, then
 * the door and see-through words and the integer rounding of the book maps' own `wallData`, with the scene's padding offset.
 * @param {number[][]} walls recipe walls `[gx0, gy0, gx1, gy1, door?, see?]`
 * @param {{turn: number, scale: number[], ox: number, oy: number}} reg
 * @param {number} grid the official scene's `grid.size`
 * @param {{sceneX: number, sceneY: number}} dims the scene's `dimensions`
 */
export function registeredWalls(walls, reg, grid, dims) {
  const placed = walls.map(([x0, y0, x1, y1, ...rest]) => {
    const a = registeredPoint(reg, grid, x0, y0);
    const b = registeredPoint(reg, grid, x1, y1);
    return [a.x, a.y, b.x, b.y, ...rest];
  });
  // Pixels already: one pixel a "square", no origin cell, so `wallData` only adds the padding and does the words and rounding.
  return wallData(placed, { size: 1, origin: { col: 0, row: 0 } }, dims);
}

/** A wall as a comparable text: its endpoints in order, and its door. */
const wallKey = (w) => {
  const [a, b] = [[w.c[0], w.c[1]], [w.c[2], w.c[3]]].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  return `${a}|${b}|${w.door ?? 0}`;
};

/** True when two wall sets are the same segments and doors, in any order or direction. */
export function sameWalls(found, expected) {
  if (found.length !== expected.length) return false;
  const a = found.map(wallKey).sort();
  const b = expected.map(wallKey).sort();
  return a.every((k, i) => k === b[i]);
}

/**
 * @param {{id: string, name: string, tag: string}} map a MapEntry of `planBookMapJobs`
 * @param {{width: number, height: number, size: number, padding: number, color?: string, alpha?: number}} geometry
 * @param {{src: string, folder: string|null, levelId: string}} where
 * @returns {object} for `Scene.implementation.create(data, { keepId: true })`
 */
export function officialSceneData(map, geometry, where) {
  const base = bookMapSceneData({ id: map.id, name: map.name, tag: map.tag, layout: { size: geometry.size, width: geometry.width, height: geometry.height } }, where);
  const grid = { ...base.grid };
  if (geometry.color) grid.color = geometry.color;
  if (geometry.alpha !== undefined) grid.alpha = geometry.alpha;
  return { ...base, padding: geometry.padding, grid };
}

/** The walls a plan entry will add: the publisher's, ours registered, or none. */
function wallPlan(match, doc, map) {
  const theirs = officialWalls(doc.walls);
  if (theirs.length) return { kind: 'official', list: theirs };
  if (match.reg && map.walls?.length) return { kind: 'registered', list: map.walls, reg: match.reg, grid: match.grid };
  return null;
}

/** The create data of a plan entry's walls for a scene with these `dimensions`. */
export const wallsFor = (walls, dims) => (walls.kind === 'official' ? walls.list.map((w) => ({ ...w, c: [...w.c] })) : registeredWalls(walls.list, walls.reg, walls.grid, dims));

/**
 * What the import does with each of our book maps (D6.2). `world(id)` describes a scene already in the world:
 * `{ src, tokenCount, wallCount, walls: [{ c, door }], dims: { sceneX, sceneY }, placed?: { lights, sounds, notes, drawings, tiles, regions } }`, or null for none.
 * States: `made` (no scene yet), `upgraded` (the import's own PDF picture, no tokens: the official picture replaces it),
 * `repointed` (the picture is already an official file of that module, now another), `kept-tokens` (the import's picture under
 * placed tokens), `kept` (already the official picture, or the GM's own art), and the refusals `missing-art`, `bad-art`,
 * `not-in-bundle`, `no-map`. A refusal writes nothing.
 * @param {object} args
 * @param {object[]} args.matches `readMatchFile` scene entries
 * @param {object} args.bundle `readBundle`'s bundle
 * @param {Map<string, object>} args.maps our MapEntries by id (`planBookMapJobs`)
 * @param {(id: string) => object|null} args.world
 * @param {string} args.dir the world's maps folder (`bookMapsIO().mapsDir()`)
 * @param {Set<string>} [args.missingArt] official picture paths the server did not serve
 * @returns {object[]} one per match, in recipe order
 */
export function planOfficialScenes({ matches, bundle, maps, world, dir, missingArt = new Set() }) {
  return matches.map((match) => {
    const entry = { id: match.id, module: match.module, state: 'not-in-bundle', notes: [] };
    const found = findOfficialScene(bundle, match);
    if (!found) return entry;
    const map = maps.get(match.id);
    if (!map) return { ...entry, state: 'no-map' };
    const src = officialArtPath(found.doc, match.module);
    const geometry = officialGeometry(found.doc);
    if (!src || !geometry) return { ...entry, state: 'bad-art' };
    if (found.by === 'name') entry.notes.push('found by name: its _id has changed');
    const scene = world(match.id);
    const walls = wallPlan(match, found.doc, map);
    const done = (state, extra = {}) => ({ ...entry, state, src, geometry, map, walls, ...extra });
    const needsArt = (state, extra) => (missingArt.has(src) ? { ...entry, state: 'missing-art', src } : done(state, extra));

    if (!scene) return needsArt('made', { addWalls: !!walls });
    const own = ownsSrc(scene.src, match.id, dir);
    if (own && scene.tokenCount > 0) return { ...entry, state: 'kept-tokens' };
    if (own) {
      let deleteWalls = false;
      if (scene.wallCount > 0) {
        deleteWalls = sameWalls(scene.walls, wallData(map.walls ?? [], map.layout, scene.dims));
        if (!deleteWalls) entry.notes.push("the GM's own walls stay; they fit the old picture");
      }
      const placed = placedNote(scene.placed);
      if (placed) entry.notes.push(placed);
      return needsArt('upgraded', { deleteWalls, addWalls: !!walls && (scene.wallCount === 0 || deleteWalls) });
    }
    if (scene.src === src) return done('kept', { addWalls: !!walls && scene.wallCount === 0 });
    if (typeof scene.src === 'string' && scene.src.startsWith(`modules/${match.module}/`)) return needsArt('repointed', { addWalls: false });
    return { ...entry, state: 'kept' };
  });
}

/** One line per state with a count, and one row per map, for the window (ids and our words only). */
export function sceneSummary(plan) {
  const counts = Object.keys(SCENE_STATES).map((state) => ({ state, label: SCENE_STATES[state], n: plan.filter((p) => p.state === state).length })).filter((c) => c.n);
  const wallsOf = (p) => (p.addWalls && p.walls ? { official: 'their walls', registered: 'our walls, registered' }[p.walls.kind] : '');
  const rows = plan.map((p) => ({ id: p.id, state: p.state, label: SCENE_STATES[p.state] ?? p.state, walls: wallsOf(p), note: [p.reason, ...(p.notes ?? [])].filter(Boolean).join('; ') }));
  return { counts, rows };
}

const WRITTEN = new Set(['made', 'upgraded', 'repointed', 'kept']);

/**
 * Write the plan (D6.2). Never overwrites a GM's work: a scene is changed only in the states the plan set for it, and an entry
 * that fails keeps its error and the rest go on.
 * @param {object[]} plan `planOfficialScenes`
 * @param {object} io `officialScenesIO()` or a fake: `sceneFolder`, `levelId`, `createScene`, `findScene`, `updatePicture`,
 *   `updateGeometry`, `deleteWalls`, `createWalls`, `dimensions`
 * @param {{ onProgress?: (p: {done: number, total: number}) => void }} [options]
 * @returns {Promise<object[]>} copies in order; a written entry may become `failed` with a `reason`
 */
export async function writeOfficialScenes(plan, io, { onProgress } = {}) {
  const out = plan.map((p) => ({ ...p }));
  const todo = out.filter((p) => WRITTEN.has(p.state) && (p.state !== 'kept' || p.addWalls));
  let where = null;
  const place = async () => (where ??= { folder: await io.sceneFolder(), levelId: io.levelId() });
  const add = (doc, p) => (p.addWalls && p.walls ? io.createWalls(doc, wallsFor(p.walls, io.dimensions(doc))) : null);
  let done = 0;
  for (const p of todo) {
    let stage = 'create';
    try {
      if (p.state === 'made') {
        const doc = await io.createScene(officialSceneData(p.map, p.geometry, { src: p.src, ...(await place()) }));
        stage = 'walls';
        await add(doc, p);
      } else {
        const scene = io.findScene(p.id);
        // The picture is the plan's only sign that an upgrade is done (`ownsSrc`), so it is the last thing changed before the new
        // walls: a run that stops earlier plans `upgraded` again, one that stops after it plans `kept` with `addWalls` (no walls).
        // The old walls go first: `sameWalls` compares them with ours at the scene's current size.
        if (p.state === 'upgraded') {
          stage = 'walls-delete';
          if (p.deleteWalls) await io.deleteWalls(scene.doc);
          stage = 'geometry';
          await io.updateGeometry(scene.doc, p.geometry);
        }
        stage = 'picture';
        if (p.state !== 'kept') await io.updatePicture(scene.doc, scene.levelId, p.src);
        stage = 'walls';
        await add(scene.doc, p);
      }
    } catch (err) {
      Object.assign(p, { state: 'failed', reason: `${stage}-failed` });
      console.warn(`Sprinter Module Transfer | Scene ${p.id} not written (${p.reason}):`, err);
    }
    onProgress?.({ done: ++done, total: todo.length });
  }
  return out;
}
