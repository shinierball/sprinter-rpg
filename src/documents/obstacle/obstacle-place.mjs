/**
 * Putting a trap on the map: a trap item (a loot item of type Trap, or a crafted `gear` item tagged `item.trap`) dropped on the
 * canvas becomes a one-square Region holding a `trap` behaviour with a copy of the item's trap fields. A GM's drop is
 * GM-only to see; a player's drop (through the GM relay, which re-checks who owns the item) is visible to its placer, and
 * the item loses one unit. Only a GM client writes the Region. A loot item of type Box dropped on the canvas becomes a cache
 * Region the same way (`placeCacheFromItem`): GM-only to see while it is concealed, and only a GM places one.
 */
import { TRAP_TAG, TRAP_LOOT_TYPE, TRAP_TAGS } from '../../data/tag-vocabulary.mjs';
import { TRAP_DROP_SQUARES, TRAP_BEHAVIOR_TYPE, CACHE_BEHAVIOR_TYPE } from '../../data/rules/trap-rules.mjs';
import { hasConcealmentTag } from '../../data/rules/detect-rules.mjs';
import { sanitizeLootBox } from '../../data/loot-box-rows.mjs';
import { isLootBoxType } from '../../models/items/loot-model.mjs';
import { getItemAllTags } from '../active-tags.mjs';
import { registerRelayAction, requestRelay } from '../../utils/gm-relay.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { promptChoicePicks } from '../../utils/ui/choice-picker.mjs';
import { isMarkerActor } from '../../utils/area/marker.mjs';

const text = langText({
  'COG.Obstacle.Trap.TargetTitle': 'Who does {name} spring for?',
  'COG.Obstacle.Trap.TargetLabel': 'Target',
  'COG.Obstacle.Trap.TargetPlace': 'Place trap'
});

/** The GM relay action a player's drop goes through. */
const OBSTACLE_PLACE_RELAY = 'obstaclePlace';

const FALLBACK_SIZE = 100;
const CRAFTED_KIND_TAG = `${TRAP_TAGS.kindPrefix}crafted`;

/** The core Region visibility levels (`CONST.REGION_VISIBILITY`), with the book values for a run that has none. */
export function regionVisibility() {
  const v = globalThis.CONST?.REGION_VISIBILITY ?? {};
  return { GAMEMASTER: v.GAMEMASTER ?? 1, ALWAYS: v.ALWAYS ?? 2, OBSERVER: v.OBSERVER ?? 3 };
}

/** Whether an item can be placed as a trap: a loot item of type Trap, or any item carrying the tag `item.trap`. */
export function isTrapItem(item) {
  if (!item) return false;
  if (item.type === 'loot' && item.system?.lootType === TRAP_LOOT_TYPE) return true;
  return getItemAllTags(item).has(TRAP_TAG);
}

/** Whether an item can be placed as a cache: a loot item of type Box (a chest the GM filled with prize rows). */
export function isBoxItem(item) {
  return item?.type === 'loot' && isLootBoxType(item.system?.lootType);
}

/**
 * The trap behaviour data a trap item places: its name, picture and tags, where it came from, and a copy of its trap fields.
 * An item with no trap fields (a crafted `gear` trap) places the field defaults and the kind `crafted`.
 * @param {object} item
 * @param {{ userId?: string, actorUuid?: string, onlyTarget?: string }} [placedBy] `onlyTarget`: the one creature it springs for (a targeted trap, picked at placement)
 * @returns {{ name: string, img: string, tags: string[], sourceUuid: string, trap: object, placedBy: { userId: string, actorUuid: string }, onlyTarget?: string }}
 */
export function trapDataFromItem(item, { userId = '', actorUuid = '', onlyTarget = '' } = {}) {
  const own = item.system?.trap && typeof item.system.trap === 'object' ? foundry.utils.deepClone(item.system.trap) : {};
  const tags = [...new Set((Array.isArray(item.system?.tags) ? item.system.tags : []).filter((t) => typeof t === 'string'))];
  if (!tags.some((t) => t.startsWith(TRAP_TAGS.kindPrefix))) tags.push(CRAFTED_KIND_TAG);
  return { name: item.name ?? '', img: item.img ?? '', tags, sourceUuid: item.uuid ?? '', trap: own, placedBy: { userId, actorUuid }, ...(onlyTarget ? { onlyTarget } : {}) };
}

/**
 * The creatures a targeted trap may be set for: the actors of the scene's tokens, once each. Empty unless the item is targeted;
 * markers are not creatures.
 * @param {object} item a trap item
 * @param {Scene} scene
 * @returns {Array<{ value: string, label: string }>} value is the actor uuid the trap compares at spring time
 */
function trapTargetChoices(item, scene) {
  if (item?.system?.trap?.targeted !== true) return [];
  const seen = new Set();
  const choices = [];
  for (const token of scene?.tokens?.contents ?? scene?.tokens ?? []) {
    const actor = token.actor;
    if (!actor || isMarkerActor(actor) || seen.has(actor.uuid)) continue;
    seen.add(actor.uuid);
    choices.push({ value: actor.uuid, label: token.name || actor.name || '' });
  }
  return choices;
}

/**
 * Ask who a targeted trap springs for, as it is placed. A trap that is not targeted (or a scene with nobody on it) asks nothing.
 * @param {object} item
 * @param {Scene} scene
 * @returns {Promise<string|null>} the actor uuid, '' when nothing was asked, null when the placer cancelled (nothing is placed)
 */
export async function askTrapTarget(item, scene) {
  const candidates = trapTargetChoices(item, scene);
  if (!candidates.length) return '';
  const picks = await promptChoicePicks({
    title: text('COG.Obstacle.Trap.TargetTitle', { name: item.name ?? '' }),
    entries: [{ key: 'target', label: text('COG.Obstacle.Trap.TargetLabel'), candidates }],
    confirmLabel: text('COG.Obstacle.Trap.TargetPlace')
  });
  return picks ? (picks.target ?? '') : null;
}

/**
 * The cache behaviour data a box item places: its name, picture and tags, where it came from, a copy of its prize rows, and
 * `hasBox` so the cache can be opened. Changing the rows later means editing the item and copying it again.
 * @param {object} item
 */
export function cacheDataFromItem(item) {
  const tags = [...new Set((Array.isArray(item.system?.tags) ? item.system.tags : []).filter((t) => typeof t === 'string'))];
  return { name: item.name ?? '', img: item.img ?? '', tags, sourceUuid: item.uuid ?? '', hasBox: true, box: foundry.utils.deepClone(sanitizeLootBox(item.system?.box)) };
}

/**
 * The cache behaviour data for any item found on the map (not a box): a cache whose one prize row is that item, so the finder
 * opens it with the rules a dropped box already has (10.95 D5, Question 5913 a).
 * @param {object} item
 */
export function cacheDataForFoundItem(item) {
  const tags = [...new Set((Array.isArray(item.system?.tags) ? item.system.tags : []).filter((t) => typeof t === 'string'))];
  const prize = { kind: 'item', uuid: item.uuid ?? '', name: item.name ?? '', img: item.img ?? '', quantity: 1 };
  return { name: item.name ?? '', img: item.img ?? '', tags, sourceUuid: item.uuid ?? '', hasBox: true, box: sanitizeLootBox({ contents: [prize] }) };
}

/**
 * Create a Region holding one behaviour (the trap or the cache) on a scene.
 * @param {Scene} scene
 * @param {{ x: number, y: number }} point the top-left corner of the first square
 * @param {{ type: string, name: string, system: object }} behavior
 * @param {{ visibility?: number, ownership?: Record<string, number>, squares?: number, flags?: object }} [options] `flags` are this system's flags on the Region (a scenario's mark, a hub trap's key)
 * @returns {Promise<Region|null>}
 */
export async function createObstacleRegion(scene, point, behavior, { visibility = regionVisibility().GAMEMASTER, ownership = null, squares = TRAP_DROP_SQUARES, flags = null } = {}) {
  const grid = Number(scene?.grid?.size) || FALLBACK_SIZE;
  const side = grid * Math.max(1, Math.trunc(Number(squares)) || 1);
  const base = {
    name: behavior.name,
    shapes: [{ type: 'rectangle', x: point.x, y: point.y, width: side, height: side, rotation: 0, hole: false }],
    behaviors: [{ type: behavior.type, name: behavior.name, system: behavior.system }],
    visibility,
    ...(ownership ? { ownership: { default: globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.NONE ?? 0, ...ownership } } : {})
  };
  const data = flags && Object.keys(flags).length ? withFlags(base, flags) : base;
  const [region] = (await scene.createEmbeddedDocuments('Region', [data])) ?? [];
  return region ?? null;
}

/** One unit of the placed item leaves its owner's inventory. */
async function spendOneUnit(item) {
  if (item.parent?.documentName !== 'Actor') return;
  const quantity = Number(item.system?.quantity) || 1;
  if (quantity > 1) await item.update({ 'system.quantity': quantity - 1 });
  else await item.delete();
}

/**
 * Place a trap item on a scene. Runs on a GM client. The placer's user decides who sees it: a GM's trap shows to GMs only; a
 * player's shows to that player (OBSERVER) and the item loses one unit.
 * @param {object} item a trap item
 * @param {Scene} scene
 * @param {{ x: number, y: number }} point
 * @param {{ user?: User, onlyTarget?: string }} [options] the user who dropped it; the creature a targeted trap springs for
 * @returns {Promise<Region|null>}
 */
async function placeTrapFromItem(item, scene, point, { user = globalThis.game?.user, onlyTarget = '' } = {}) {
  const level = regionVisibility();
  const asPlayer = user && user.isGM !== true;
  const actorUuid = item.parent?.documentName === 'Actor' ? item.parent.uuid : '';
  const region = await createObstacleRegion(scene, point, {
    type: TRAP_BEHAVIOR_TYPE,
    name: item.name ?? '',
    system: trapDataFromItem(item, { userId: user?.id ?? '', actorUuid, onlyTarget })
  }, {
    visibility: asPlayer ? level.OBSERVER : level.GAMEMASTER,
    ownership: asPlayer ? { [user.id]: globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OBSERVER ?? 2 } : null
  });
  if (region) await spendOneUnit(item);
  return region;
}

/**
 * Place a box item on a scene as a cache. Runs on a GM client; nothing leaves anyone's inventory (the box stays the GM's template).
 * A cache whose item carries a concealment tag is GM-only to see until it is found; one without is in plain sight.
 * @param {object} item a loot item of type Box
 * @param {Scene} scene
 * @param {{ x: number, y: number }} point
 * @returns {Promise<Region|null>}
 */
async function placeCacheFromItem(item, scene, point) {
  const level = regionVisibility();
  const data = cacheDataFromItem(item);
  return createObstacleRegion(scene, point, { type: CACHE_BEHAVIOR_TYPE, name: data.name, system: data }, {
    visibility: hasConcealmentTag(data.tags) ? level.GAMEMASTER : level.ALWAYS
  });
}

/** Whether an actor uuid belongs to a token on the scene. */
const isTargetOnScene = (uuid, scene) => Array.from(scene?.tokens?.contents ?? scene?.tokens ?? []).some((token) => token.actor?.uuid === uuid);

const finite = (v) => Number.isFinite(Number(firstScalar(v, NaN)));

registerRelayAction(OBSTACLE_PLACE_RELAY, {
  authorize(payload, requester) {
    const item = fromUuidSync(String(firstScalar(payload?.itemUuid, '')), { strict: false });
    if (!item || !(isTrapItem(item) || isBoxItem(item)) || !globalThis.game?.scenes?.get?.(String(firstScalar(payload?.sceneId, '')))) return false;
    if (!finite(payload?.x) || !finite(payload?.y)) return false;
    // A target is a creature standing on the scene: anything else is a forged request.
    const target = String(firstScalar(payload?.onlyTarget, ''));
    if (target && !isTargetOnScene(target, globalThis.game.scenes.get(String(firstScalar(payload?.sceneId, ''))))) return false;
    if (requester?.isGM) return true;
    if (isBoxItem(item)) return false;
    if (item.parent?.documentName !== 'Actor' || item.parent.testUserPermission?.(requester, 'OWNER') !== true) return false;
    // A player's trap goes on a scene the owning actor stands on (no distance: Question 2959 a).
    const scene = globalThis.game.scenes.get(String(firstScalar(payload?.sceneId, '')));
    return [...(scene?.tokens ?? [])].some((token) => token.actorId === item.parent.id || token.actor?.uuid === item.parent.uuid);
  },
  async apply(payload, requester) {
    const item = fromUuidSync(String(firstScalar(payload.itemUuid, '')), { strict: false });
    const scene = globalThis.game.scenes.get(String(firstScalar(payload.sceneId, '')));
    const point = { x: Number(firstScalar(payload.x, 0)), y: Number(firstScalar(payload.y, 0)) };
    const region = isBoxItem(item) ? await placeCacheFromItem(item, scene, point) : await placeTrapFromItem(item, scene, point, { user: requester, onlyTarget: String(firstScalar(payload.onlyTarget, '')) });
    return region?.uuid ?? '';
  }
});

/**
 * Ask for a trap item or a box item to be placed (a GM's client writes it, so a player's request goes through the relay).
 * @param {object} item
 * @param {Scene} scene
 * @param {{ x: number, y: number }} point
 * @param {{ onlyTarget?: string }} [options] the creature a targeted trap springs for
 * @returns {Promise<boolean>}
 */
export async function requestTrapPlacement(item, scene, point, { onlyTarget = '' } = {}) {
  const reply = await requestRelay(OBSTACLE_PLACE_RELAY, { itemUuid: item.uuid, sceneId: scene.id, x: point.x, y: point.y, ...(onlyTarget ? { onlyTarget } : {}) });
  return reply.ok === true;
}
