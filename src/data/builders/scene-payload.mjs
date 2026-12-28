/**
 * src/data/builders/scene-payload.mjs
 * `buildScenePayload(spec, { resolve, warnings })`: the Scene create data of an example scene (10.100c). Reached as `buildPayload('scene', spec,
 * { resolve })`. Pure: no Foundry globals needed (the few core constants it writes are read from `CONST` when it exists, else the v14 values).
 *
 * Spec (squares are grid squares; every placeable gets an explicit `_id` from `sceneChildId`, a station owning the counter block `index * 100`):
 *   { type: 'scene', _id, name, size: { across, down }, palette: { background, floor, floorStroke, label, labelText },
 *     tags?: string[], flags?, stations: [{ id, index, label, floor: { x, y, w, h }, walls?: [[x0, y0, x1, y1, door?]],
 *       tokens?: [{ actor, at: [col, row], disposition?: 'friendly'|'neutral'|'hostile' }], note?: { journal, page, at?: [col, row] } }] }
 * A station may also carry, each placed by `at: [col, row]` (one square) with a station-local `ref` another entry can name:
 *   walls:  an entry is `[x0, y0, x1, y1, door?]` or `{ c, door?, lock?, hidden?, ref? }`; `lock: { keyItem?, keyId?, ... }` locks the door,
 *           `hidden: { concealment?, foundText?, ... }` makes it a secret door (the key id of `keyItem` is that item's identifier)
 *   traps:  `{ item, at, ref?, springsOnMobs?, teleport?: { to: [col, row] } }` a GM-only trap Region of the item (a teleport trap
 *           also gets the core Teleport Token behavior and its exit Region)
 *   caches: `{ item, at, ref?, lock?, trapRef?, hidden? }` the Region a box (or any found item) places, through `itemRegionSpec`
 *   zones:  `{ behavior, rect: { x, y, w, h }, name?, system?, visibility? }` a Region of any behavior type, a rectangle in squares; GM-only unless
 *           `visibility` is 'always' (everyone sees it) or 'observer' (an unknown word falls back to GM-only)
 *
 * `resolve(id)` returns a compiled example payload (an actor, or a journal for a Note) by `_id`; an unknown reference throws.
 * The scene has no background picture: one Level carries the flat colour, each station's floor is a Drawing (D2.1).
 */
import { setPath } from '../../utils/set-path.mjs';
import { obstacleRegionData, trapDataFromItem, itemRegionSpec, regionVisibility } from '../../utils/obstacle/region-data.mjs';
import { lockBag, withWallLock } from '../../utils/obstacle/lock-host.mjs';
import { withWallHidden } from '../../utils/obstacle/hidden-door-flag.mjs';
import { TRAP_BEHAVIOR_TYPE, TELEPORT_BEHAVIOR_TYPE } from '../../data/rules/trap-rules.mjs';
import { FEET_PER_SPACE } from '../../utils/area/area-geometry.mjs';
import { sceneTagsUpdate } from '../../utils/floor/scene-tags.mjs';
import { sceneChildId } from '../../content/specs/examples/ids.mjs';
import { exampleUuid } from '../../content/specs/examples/refs.mjs';

/** Grid pixels per square: the Foundry default, and the size every example scene uses. */
const SCENE_GRID_PX = 100;

/** The font every label uses (GEMINI Principle 6). */
const LABEL_FONT = 'Oswald';
const LABEL_FONT_SIZE = 40;
const NOTE_ICON_SIZE = 40;
const STATION_BLOCK = 100;
/** The pack the trap and box items are published in: a Region keeps the compendium uuid of its item. */
const ITEM_PACK = 'examples-items';

/** The core values this builder writes (`CONST.GRID_TYPES`, `FOG_EXPLORATION_MODES`, `WALL_DOOR_TYPES`, `WALL_DOOR_STATES`, `DRAWING_FILL_TYPES`, `TOKEN_DISPOSITIONS`); Foundry's own when present. */
function core() {
  const c = globalThis.CONST ?? {};
  return {
    gridSquare: c.GRID_TYPES?.SQUARE ?? 1,
    fogIndividual: c.FOG_EXPLORATION_MODES?.INDIVIDUAL ?? 1,
    doorNone: c.WALL_DOOR_TYPES?.NONE ?? 0,
    doorDoor: c.WALL_DOOR_TYPES?.DOOR ?? 1,
    doorSecret: c.WALL_DOOR_TYPES?.SECRET ?? 2,
    doorLocked: c.WALL_DOOR_STATES?.LOCKED ?? 2,
    fillNone: c.DRAWING_FILL_TYPES?.NONE ?? 0,
    fillSolid: c.DRAWING_FILL_TYPES?.SOLID ?? 1,
    friendly: c.TOKEN_DISPOSITIONS?.FRIENDLY ?? 1,
    neutral: c.TOKEN_DISPOSITIONS?.NEUTRAL ?? 0,
    hostile: c.TOKEN_DISPOSITIONS?.HOSTILE ?? -1
  };
}

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** `flags` with the scene tags written under the owner's update key (`sceneTagsUpdate`); the rest of the flags stay. */
function withSceneTags(flags, tags) {
  const holder = { flags: isPlain(flags) ? structuredClone(flags) : {} };
  if (tags?.length) for (const [path, value] of Object.entries(sceneTagsUpdate(tags))) setPath(holder, path, value);
  return holder.flags;
}

/**
 * The actor ids a scene spec places, in order, without repeats: what an Adventure must carry for its tokens to resolve (D1.2).
 * @param {object} spec a scene spec
 * @returns {string[]}
 */
export function sceneActorIds(spec) {
  const ids = [];
  for (const station of Array.isArray(spec?.stations) ? spec.stations : []) {
    for (const token of Array.isArray(station.tokens) ? station.tokens : []) if (token?.actor && !ids.includes(token.actor)) ids.push(token.actor);
  }
  return ids;
}

/** The journal ids the Notes of a scene spec link, in order, without repeats. */
export function sceneJournalIds(spec) {
  const ids = [];
  for (const station of Array.isArray(spec?.stations) ? spec.stations : []) {
    const id = station.note?.journal;
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/**
 * @param {object} spec a scene spec
 * @param {{ resolve?: (id: string) => object|null, warnings?: Array }} [options]
 * @returns {object} Scene create data (no `_stats`; the pack shaper stamps it)
 */
/** A zone's Region visibility from its spec word: 'always' or 'observer', else GM-only. */
function zoneVisibility(word) {
  const level = regionVisibility();
  return { always: level.ALWAYS, observer: level.OBSERVER }[String(word ?? '').toLowerCase()] ?? level.GAMEMASTER;
}

export function buildScenePayload(spec, { resolve = () => null } = {}) {
  const input = isPlain(spec) ? spec : {};
  const need = (cond, message) => { if (!cond) throw new Error(`scene "${input.name ?? input._id}": ${message}`); };
  need(/^[A-Za-z0-9]{16}$/.test(String(input._id)), '_id must be 16 letters or digits');
  need(input.size?.across > 0 && input.size?.down > 0, 'size needs across and down squares');
  const sceneId = input._id;
  const size = SCENE_GRID_PX;
  const k = core();
  const px = (squares) => Math.round(squares * size);
  const levelId = sceneChildId(sceneId, 'l', 1);
  const palette = isPlain(input.palette) ? input.palette : {};
  const out = { drawings: [], tokens: [], notes: [], walls: [], regions: [] };
  const seen = new Set([levelId]);
  const claim = (id) => { need(!seen.has(id), `duplicate placeable id ${id}`); seen.add(id); return id; };

  for (const station of Array.isArray(input.stations) ? input.stations : []) {
    need(Number.isInteger(station.index) && station.index >= 0 && station.index <= 9, `station "${station.id}" needs an index 0..9`);
    const base = station.index * STATION_BLOCK;
    const at = (kind, i) => { need(i < STATION_BLOCK - 1, `station "${station.id}" holds at most 99 of one kind`); return claim(sceneChildId(sceneId, kind, base + 1 + i)); };
    const { x, y, w, h } = station.floor ?? {};
    need([x, y, w, h].every(Number.isFinite) && w > 0 && h > 0, `station "${station.id}" needs a floor`);
    need(x >= 0 && y >= 0 && x + w <= input.size.across && y + h <= input.size.down, `station "${station.id}" floor leaves the scene`);

    // The floor and its label strip. The floor shows to everyone; the label is the GM's.
    out.drawings.push({
      _id: at('d', 0), x: px(x), y: px(y), shape: { type: 'r', width: px(w), height: px(h) },
      fillType: k.fillSolid, fillColor: palette.floor, fillAlpha: 0.6, strokeWidth: 4, strokeColor: palette.floorStroke, strokeAlpha: 1,
      locked: true, hidden: false
    });
    out.drawings.push({
      _id: at('d', 1), x: px(x), y: px(y), shape: { type: 'r', width: px(w), height: size },
      fillType: k.fillSolid, fillColor: palette.label, fillAlpha: 0.85, strokeWidth: 0, strokeColor: palette.label, strokeAlpha: 0,
      text: station.label, fontFamily: LABEL_FONT, fontSize: LABEL_FONT_SIZE, textColor: palette.labelText, textAlpha: 1,
      locked: true, hidden: true
    });
    // Station-local names of the traps and walls a cache or door entry may point at, as Scene uuids.
    const refs = new Map();
    const refName = (kind, ref) => `${kind}:${ref}`;
    const keyIdOf = (lock) => {
      const { keyItem, ...rest } = lock;
      if (!keyItem) return rest;
      const key = resolve(keyItem);
      need(key, `station "${station.id}": unknown key item "${keyItem}"`);
      return { ...rest, keyId: key.system.identifier };
    };
    (station.walls ?? []).forEach((entry, i) => {
      const wall = Array.isArray(entry) ? { c: entry.slice(0, 4), door: entry[4] } : entry;
      const [x0, y0, x1, y1] = wall.c;
      let data = { _id: at('w', i), c: [px(x0), px(y0), px(x1), px(y1)], door: wall.hidden ? k.doorSecret : wall.door ? k.doorDoor : k.doorNone };
      if (wall.lock) data = { ...withWallLock(data, keyIdOf(wall.lock)), ds: k.doorLocked };
      if (wall.hidden) data = withWallHidden(data, wall.hidden);
      if (wall.ref) refs.set(refName('wall', wall.ref), `Scene.${sceneId}.Wall.${data._id}`);
      out.walls.push(data);
    });
    (station.tokens ?? []).forEach((token, i) => {
      const actor = resolve(token.actor);
      need(actor, `station "${station.id}": unknown actor "${token.actor}"`);
      const proto = structuredClone(actor.prototypeToken ?? {});
      const stance = token.disposition ?? 'friendly';
      need(['friendly', 'neutral', 'hostile'].includes(stance), `station "${station.id}": token "${actor.name}" has an unknown disposition "${stance}"`);
      const disposition = k[stance];
      out.tokens.push({
        ...proto, _id: at('t', i), actorId: actor._id, name: proto.name ?? actor.name, level: levelId,
        x: px(token.at[0]), y: px(token.at[1]), disposition, sight: { ...(proto.sight ?? {}), enabled: true }
      });
    });
    // Regions. Each Region and each of its behaviors takes the station's next `r` and `b` counters, in the order below.
    let regionCount = 0;
    let behaviorCount = 0;
    const regionId = () => at('r', regionCount++);
    const addRegion = (data, id = regionId()) => {
      out.regions.push({ _id: id, ...data, behaviors: data.behaviors.map((behavior) => ({ ...behavior, _id: at('b', behaviorCount++) })) });
      return id;
    };
    const point = ([col, row]) => ({ x: px(col), y: px(row) });
    const itemOf = (id, what) => {
      const payload = resolve(id);
      need(payload, `station "${station.id}": unknown ${what} "${id}"`);
      return { ...payload, uuid: exampleUuid(ITEM_PACK, 'Item', payload._id) };
    };
    for (const trap of station.traps ?? []) {
      const item = itemOf(trap.item, 'trap item');
      const system = { ...trapDataFromItem(item), ...(trap.springsOnMobs ? { springsOnMobs: true } : {}) };
      const behavior = { type: TRAP_BEHAVIOR_TYPE, name: item.name, system };
      const id = regionId();
      const data = obstacleRegionData(size, point(trap.at), behavior, { visibility: regionVisibility().GAMEMASTER, squares: 1 });
      if (trap.teleport) {
        const exitId = regionId();
        const exit = obstacleRegionData(size, point(trap.teleport.to), { ...behavior, name: `${item.name} exit` }, { visibility: regionVisibility().GAMEMASTER, squares: 1 });
        addRegion({ ...exit, behaviors: [] }, exitId);
        data.behaviors.push({ type: TELEPORT_BEHAVIOR_TYPE, name: `${item.name} teleport`, system: { destinations: [`Scene.${sceneId}.Region.${exitId}`], placement: 'center', snap: true, choice: false, revealed: false } });
      }
      addRegion(data, id);
      // A cache links to the trap behavior (the Region's first), as a GM-made one does, not to its Region
      if (trap.ref) refs.set(refName('trap', trap.ref), `Scene.${sceneId}.Region.${id}.RegionBehavior.${out.regions.at(-1).behaviors[0]._id}`);
    }
    for (const cache of station.caches ?? []) {
      const item = itemOf(cache.item, 'cache item');
      const placed = itemRegionSpec(item, { hidden: cache.hidden === true });
      const system = { ...placed.behavior.system };
      if (cache.lock) Object.assign(system, { locked: true, lock: lockBag(keyIdOf(cache.lock)) });
      if (cache.trapRef) {
        const uuid = refs.get(refName('trap', cache.trapRef));
        need(uuid, `station "${station.id}": cache "${item.name}" names an unknown trap "${cache.trapRef}"`);
        system.trapUuid = uuid;
      }
      addRegion(obstacleRegionData(size, point(cache.at), { ...placed.behavior, system }, { visibility: placed.options.visibility, squares: placed.options.squares }));
    }
    for (const zone of station.zones ?? []) {
      const { x: zx, y: zy, w: zw, h: zh } = zone.rect ?? {};
      need([zx, zy, zw, zh].every(Number.isFinite) && zw > 0 && zh > 0, `station "${station.id}": a zone needs a rect`);
      const data = obstacleRegionData(size, point([zx, zy]), { type: zone.behavior, name: zone.name ?? station.label, system: zone.system ?? {} }, { visibility: zoneVisibility(zone.visibility) });
      data.shapes[0].width = px(zw);
      data.shapes[0].height = px(zh);
      addRegion(data);
    }
    if (station.note) {
      const journal = resolve(station.note.journal);
      need(journal, `station "${station.id}": unknown journal "${station.note.journal}"`);
      need((journal.pages ?? []).some((page) => page._id === station.note.page), `station "${station.id}": journal "${journal.name}" has no page "${station.note.page}"`);
      const [col, row] = station.note.at ?? [x + 1, y + 1];
      out.notes.push({
        _id: at('n', 0), entryId: journal._id, pageId: station.note.page, x: px(col) + size / 2, y: px(row) + size / 2,
        text: station.label, fontFamily: LABEL_FONT, fontSize: 24, iconSize: NOTE_ICON_SIZE, global: false
      });
    }
  }

  return {
    _id: sceneId,
    name: input.name,
    folder: null,
    active: false,
    navigation: true,
    padding: 0,
    width: px(input.size.across),
    height: px(input.size.down),
    initialLevel: levelId,
    levels: [{ _id: levelId, name: input.name, background: { color: palette.background } }],
    grid: { type: k.gridSquare, size, distance: FEET_PER_SPACE, units: 'ft' },
    tokenVision: true,
    fog: { mode: k.fogIndividual },
    environment: { globalLight: { enabled: true } },
    ...out,
    sort: 0,
    ownership: { default: 0 },
    flags: withSceneTags(input.flags, input.tags)
  };
}
