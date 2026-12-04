/**
 * Containers (12.36): a gear or loot item carrying a `container.*` tag holds other items of the same actor. Each held
 * item stays a real embedded item and stores its container's id in `system.containedIn` ('' = loose). Pure: these read
 * only the items they are handed. Where an item sits is read through `containerOf` alone.
 */
import { isInventoryItem } from '../document-types.mjs';
import { isLootBoxType } from '../../models/items/loot-model.mjs';
import { CONTAINER_TAG_PREFIX, TRAP_LOOT_TYPE } from '../../data/tag-vocabulary.mjs';

/** The stored tags of an item as strings. */
function tagsOf(item) {
  const tags = item?.system?.tags;
  return Array.isArray(tags) ? tags.map(String) : [];
}

/** The items of the actor an item belongs to; empty off an actor. */
function siblingsOf(item) {
  const parent = item?.parent;
  return parent?.documentName === 'Actor' ? [...(parent.items ?? [])] : [];
}

/**
 * Whether an item holds other items: an inventory item whose stored tags include a `container.*` tag, and not a loot
 * box or a trap (those keep their own meaning).
 * @param {object} item
 * @returns {boolean}
 */
export function isContainer(item) {
  if (!isInventoryItem(item)) return false;
  const lootType = item.system?.lootType;
  if (item.type === 'loot' && (isLootBoxType(lootType) || String(lootType ?? '').trim() === TRAP_LOOT_TYPE)) return false;
  return tagsOf(item).some((tag) => tag.startsWith(CONTAINER_TAG_PREFIX));
}

/**
 * The kind of a container in words: its first `container.*` tag's word, capitalised ('container.backpack' is 'Backpack'; the
 * catalog's four labels are these words), else ''.
 * @param {object} item
 * @returns {string}
 */
export function containerKindLabel(item) {
  const tag = tagsOf(item).find((id) => id.startsWith(CONTAINER_TAG_PREFIX));
  if (!tag) return '';
  const word = tag.slice(CONTAINER_TAG_PREFIX.length).replaceAll('-', ' ').replaceAll('_', ' ').trim();
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/**
 * The container item that holds `item`: the item on the same actor whose id `system.containedIn` names, when it is a
 * container and not the item itself. Anything else (no actor, an id nothing has, a non-container) reads as loose.
 * @param {object} item
 * @returns {object|null}
 */
export function containerOf(item) {
  const id = String(item?.system?.containedIn ?? '');
  if (!id || id === item?.id) return null;
  const parent = item?.parent;
  if (parent?.documentName !== 'Actor') return null;
  const holder = parent.items.get(id) ?? null;
  return holder && isContainer(holder) ? holder : null;
}

/**
 * The items a container holds. `deep` walks down, holder before held, each item once (a hand-made cycle in the data
 * cannot loop).
 * @param {object} container
 * @param {{ deep?: boolean }} [options]
 * @returns {object[]}
 */
export function contentsOf(container, { deep = false } = {}) {
  const everything = siblingsOf(container);
  const held = (holder) => everything.filter((item) => containerOf(item)?.id === holder.id);
  if (!deep) return held(container);
  const seen = new Set([container.id]);
  const out = [];
  const queue = [container];
  while (queue.length) {
    for (const item of held(queue.shift())) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
      queue.push(item);
    }
  }
  return out;
}

/**
 * Whether `container` is `item` or sits, at any depth, inside `item`: the test that refuses putting an item into
 * itself or into something it holds.
 * @param {object} container
 * @param {object} item
 * @returns {boolean}
 */
export function holdsWithin(container, item) {
  const seen = new Set();
  let at = container;
  while (at && !seen.has(at.id)) {
    if (at.id === item?.id) return true;
    seen.add(at.id);
    at = containerOf(at);
  }
  return false;
}

/**
 * The names of the containers an item sits in, outermost first (for "in Chest › Sack").
 * @param {object} item
 * @returns {string[]}
 */
export function heldPath(item) {
  const names = [];
  const seen = new Set([item?.id]);
  for (let at = containerOf(item); at && !seen.has(at.id); at = containerOf(at)) {
    seen.add(at.id);
    names.unshift(at.name);
  }
  return names;
}

/**
 * The creation data of a container and everything in it, for a move to another actor: each record has a fresh `_id`
 * and a `system.containedIn` pointing at its holder's new id (the root's is `into`); held gear comes out unequipped.
 * @param {object} root the container (or any item) to move
 * @param {{ into?: string, newId: () => string }} options `newId` makes an id (Foundry's `randomID` in play)
 * @returns {object[]} the root first
 */
export function itemTreeData(root, { into = '', newId }) {
  const newIds = new Map([[root.id, newId()]]);
  const held = contentsOf(root, { deep: true });
  for (const item of held) newIds.set(item.id, newId());
  const record = (item, containedIn) => {
    const data = item.toObject();
    data._id = newIds.get(item.id);
    data.system = { ...data.system, containedIn };
    if (item !== root && item.type === 'gear') data.system.equipped = false;
    return data;
  };
  return [
    record(root, into),
    ...held.map((item) => record(item, newIds.get(containerOf(item).id)))
  ];
}
