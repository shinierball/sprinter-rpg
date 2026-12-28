/**
 * src/utils/obstacle/region-data.mjs
 * The pure Region and behaviour data of the obstacle system (10.100b): the create data of a one-behaviour Region, the trap and cache
 * behaviour data an item places, and the hub's trap and item Region specs. Nothing here touches a scene, a relay or a prompt, so a
 * build step can use it without pulling in the placement modules.
 */
import { TRAP_TAGS } from '../../data/tag-vocabulary.mjs';
import { TRAP_DROP_SQUARES, TRAP_BEHAVIOR_TYPE, CACHE_BEHAVIOR_TYPE } from '../../data/rules/trap-rules.mjs';
import { hasConcealmentTag } from '../../data/rules/detect-rules.mjs';
import { sanitizeLootBox } from '../../data/loot-box-rows.mjs';
import { isLootBoxType } from '../../models/items/loot-model.mjs';
import { withFlags } from '../flags.mjs';
import { HUB_TRAP_FLAG } from '../hub/trap-key.mjs';

const CRAFTED_KIND_TAG = `${TRAP_TAGS.kindPrefix}crafted`;

/** The core Region visibility levels (`CONST.REGION_VISIBILITY`), with the book values for a run that has none. */
export function regionVisibility() {
  const v = globalThis.CONST?.REGION_VISIBILITY ?? {};
  return { GAMEMASTER: v.GAMEMASTER ?? 1, ALWAYS: v.ALWAYS ?? 2, OBSERVER: v.OBSERVER ?? 3 };
}

/** Whether an item can be placed as a cache: a loot item of type Box (a chest the GM filled with prize rows). */
export function isBoxItem(item) {
  return item?.type === 'loot' && isLootBoxType(item.system?.lootType);
}

/** A deep copy: Foundry's `deepClone` when the runtime has it, else `structuredClone`. */
const cloneData = (value) => (globalThis.foundry?.utils?.deepClone ? globalThis.foundry.utils.deepClone(value) : structuredClone(value));

const cleanTags = (item) => [...new Set((Array.isArray(item.system?.tags) ? item.system.tags : []).filter((t) => typeof t === 'string'))];

/**
 * The create data of a Region holding one behaviour: a square rectangle of `squares` grid squares at `point`.
 * @param {number} gridSize the scene's grid size in pixels
 * @param {{ x: number, y: number }} point the top-left corner of the first square
 * @param {{ type: string, name: string, system: object }} behavior
 * @param {{ visibility?: number, ownership?: Record<string, number>|null, squares?: number, flags?: object|null }} [options] `flags` are this system's flags on the Region
 */
export function obstacleRegionData(gridSize, point, behavior, { visibility = regionVisibility().GAMEMASTER, ownership = null, squares = TRAP_DROP_SQUARES, flags = null } = {}) {
  const side = gridSize * Math.max(1, Math.trunc(Number(squares)) || 1);
  const base = {
    name: behavior.name,
    shapes: [{ type: 'rectangle', x: point.x, y: point.y, width: side, height: side, rotation: 0, hole: false }],
    behaviors: [{ type: behavior.type, name: behavior.name, system: behavior.system }],
    visibility,
    ...(ownership ? { ownership: { default: globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.NONE ?? 0, ...ownership } } : {})
  };
  return flags && Object.keys(flags).length ? withFlags(base, flags) : base;
}

/**
 * The trap behaviour data a trap item places: its name, picture and tags, where it came from, and a copy of its trap fields.
 * An item with no trap fields (a crafted `gear` trap) places the field defaults and the kind `crafted`.
 * @param {object} item
 * @param {{ userId?: string, actorUuid?: string, onlyTarget?: string }} [placedBy] `onlyTarget`: the one creature it springs for (a targeted trap, picked at placement)
 * @returns {{ name: string, img: string, tags: string[], sourceUuid: string, trap: object, placedBy: { userId: string, actorUuid: string }, onlyTarget?: string }}
 */
export function trapDataFromItem(item, { userId = '', actorUuid = '', onlyTarget = '' } = {}) {
  const own = item.system?.trap && typeof item.system.trap === 'object' ? cloneData(item.system.trap) : {};
  const tags = cleanTags(item);
  if (!tags.some((t) => t.startsWith(TRAP_TAGS.kindPrefix))) tags.push(CRAFTED_KIND_TAG);
  return { name: item.name ?? '', img: item.img ?? '', tags, sourceUuid: item.uuid ?? '', trap: own, placedBy: { userId, actorUuid }, ...(onlyTarget ? { onlyTarget } : {}) };
}

/**
 * The cache behaviour data a box item places: its name, picture and tags, where it came from, a copy of its prize rows, and
 * `hasBox` so the cache can be opened. Changing the rows later means editing the item and copying it again.
 * @param {object} item
 */
export function cacheDataFromItem(item) {
  return { name: item.name ?? '', img: item.img ?? '', tags: cleanTags(item), sourceUuid: item.uuid ?? '', hasBox: true, box: cloneData(sanitizeLootBox(item.system?.box)) };
}

/**
 * The cache behaviour data for any item found on the map (not a box): a cache whose one prize row is that item, so the finder
 * opens it with the rules a dropped box already has (10.95 D5, Question 5913 a).
 * @param {object} item
 */
export function cacheDataForFoundItem(item) {
  const prize = { kind: 'item', uuid: item.uuid ?? '', name: item.name ?? '', img: item.img ?? '', quantity: 1 };
  return { name: item.name ?? '', img: item.img ?? '', tags: cleanTags(item), sourceUuid: item.uuid ?? '', hasBox: true, box: sanitizeLootBox({ contents: [prize] }) };
}

/**
 * The trap Region a hub trap row places: the item's trap fields, GM-only, `TRAP_DROP_SQUARES` square, flagged with the key.
 * @param {object} item the trap item
 * @param {{ trapKey: string, userId?: string }} options
 * @returns {{ behavior: { type: string, name: string, system: object }, options: { visibility: number, squares: number, flags: object } }}
 */
export function trapRegionSpec(item, { trapKey, userId = '' }) {
  return {
    behavior: { type: TRAP_BEHAVIOR_TYPE, name: item.name ?? '', system: trapDataFromItem(item, { userId }) },
    options: { visibility: regionVisibility().GAMEMASTER, squares: TRAP_DROP_SQUARES, flags: { [HUB_TRAP_FLAG]: trapKey } }
  };
}

/**
 * The cache Region a hub item row places: a box item as its own cache, any other item as a cache whose prize is that item.
 * GM-only to see when the item is concealed or the scenario is hidden, else in plain sight.
 * @param {object} item
 * @param {{ hidden?: boolean }} [options]
 */
export function itemRegionSpec(item, { hidden = false } = {}) {
  const data = isBoxItem(item) ? cacheDataFromItem(item) : cacheDataForFoundItem(item);
  const level = regionVisibility();
  return {
    behavior: { type: CACHE_BEHAVIOR_TYPE, name: data.name, system: data },
    options: { visibility: hidden === true || hasConcealmentTag(data.tags) ? level.GAMEMASTER : level.ALWAYS, squares: TRAP_DROP_SQUARES, flags: {} }
  };
}
