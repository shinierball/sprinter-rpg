/**
 * Moving items in and out of containers (12.36). A held item stays a real item of its actor and stores its container's id
 * in `system.containedIn`; these are the writes. Moves between actors carry a container with everything inside it.
 */
import { isContainer, containerOf, contentsOf, holdsWithin, itemTreeData } from '../../utils/gear/containers.mjs';
import { isInventoryItem } from '../../utils/document-types.mjs';
import { refuseGmOnlyItem } from '../actor/gm-only-items.mjs';
import { setItemEquipped } from './enchantments.mjs';
import { deleteTransferredItems } from './transfer-delete.mjs';
import { langText } from '../../utils/lang-text.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';

const text = langText({
  'COG.Container.NotAContainer': 'That item is not a container.',
  'COG.Container.OtherActor': 'An item can only go into a container on the same actor.',
  'COG.Container.Cycle': 'A container cannot go inside itself or inside something it holds.',
  'COG.Container.DeleteTitle': 'Delete container',
  'COG.Container.DeleteBody': '{name} holds {count} item(s). What happens to them?',
  'COG.Container.DeleteEmpty': 'Empty it into the inventory',
  'COG.Container.DeleteAll': 'Delete it and everything in it',
  'COG.Container.DeleteCancel': 'Cancel'
});

/** The answers of the delete dialog. */
const DELETE_ANSWERS = Object.freeze({ empty: 'empty', all: 'all' });

const warn = (key) => globalThis.ui?.notifications?.warn?.(text(key));

const sameActor = (a, b) => Boolean(a?.parent && b?.parent && a.parent.uuid === b.parent.uuid);

/**
 * Put an item inside a container of the same actor. Equipped gear is unequipped first. Refused (false, with a warning)
 * for a non-container, another actor's container, an item going inside itself or what it holds, or a GM-only item for a
 * non-GM; nothing is written then.
 * @param {Item} item
 * @param {Item} container
 * @returns {Promise<boolean>}
 */
export async function moveIntoContainer(item, container) {
  if (!isInventoryItem(item) || !isContainer(container)) return refused('COG.Container.NotAContainer');
  if (!sameActor(item, container)) return refused('COG.Container.OtherActor');
  if (holdsWithin(container, item)) return refused('COG.Container.Cycle');
  if (refuseGmOnlyItem(item)) return false;
  // Gear goes through the equip path so auras, slots and lights end there; an item already off writes nothing.
  if (item.type === 'gear' && !(await setItemEquipped(item, false))) return false;
  await item.update({ 'system.containedIn': container.id });
  return true;
}

function refused(key) {
  warn(key);
  return false;
}

/**
 * Take an item out of its container into the loose inventory (not one level up: the player asked to take it out).
 * @param {Item} item
 * @returns {Promise<boolean>} whether anything was written
 */
export async function takeOutOfContainer(item) {
  if (!item?.system?.containedIn) return false;
  await item.update({ 'system.containedIn': '' });
  return true;
}

/**
 * Empty a container: what it holds directly goes to the container's own holder (loose when it is loose), so a nested
 * sack keeps what it holds.
 * @param {Item} container
 * @returns {Promise<number>} how many items moved
 */
export async function emptyContainer(container) {
  const held = contentsOf(container);
  if (!held.length) return 0;
  const to = containerOf(container)?.id ?? '';
  await container.parent.updateEmbeddedDocuments('Item', held.map((item) => ({ _id: item.id, 'system.containedIn': to })));
  return held.length;
}

/**
 * Ask what a delete does to what a container holds. A container that holds nothing, or an item that is no container,
 * asks nothing and answers `'empty'`.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {Promise<'empty'|'all'|null>} null: cancelled
 */
export async function confirmContainerDelete(actor, item) {
  const count = isContainer(item) ? contentsOf(item).length : 0;
  if (!count) return DELETE_ANSWERS.empty;
  const DialogV2 = globalThis.foundry?.applications?.api?.DialogV2;
  if (typeof DialogV2?.wait !== 'function') return DELETE_ANSWERS.empty;
  const answer = await DialogV2.wait({
    window: { title: text('COG.Container.DeleteTitle') },
    content: `<p>${escapeAttr(text('COG.Container.DeleteBody', { name: item.name, count }))}</p>`,
    buttons: [
      { action: DELETE_ANSWERS.empty, icon: 'fa-solid fa-box-open', label: text('COG.Container.DeleteEmpty'), default: true },
      { action: DELETE_ANSWERS.all, icon: 'fa-solid fa-trash', label: text('COG.Container.DeleteAll') },
      { action: 'cancel', icon: 'fa-solid fa-xmark', label: text('COG.Container.DeleteCancel') }
    ],
    rejectClose: false,
    modal: true
  });
  return answer === DELETE_ANSWERS.empty || answer === DELETE_ANSWERS.all ? answer : null;
}

/**
 * Move an item to another actor, a container with everything inside it, nesting kept: the tree is created on `target`
 * in one call, then every original is deleted in one request (through the GM relay when the user cannot delete on the
 * old actor). Refused (empty result, a warning) for a non-GM when the tree holds a GM-only item; nothing is written then.
 * @param {Item} item the root, embedded on the old actor
 * @param {Actor} target
 * @param {{ into?: string, editRoot?: (data: object) => object, keepOriginal?: boolean }} [options] `into`: the id of a
 *   container already on `target` to land inside; `editRoot` reshapes the root's creation data; `keepOriginal` copies
 *   without deleting (a merchant with endless stock)
 * @returns {Promise<Item[]>} the created items, the root first
 */
export async function moveItemTree(item, target, { into = '', editRoot = (data) => data, keepOriginal = false } = {}) {
  const from = item?.parent;
  if (!from || !target || from.uuid === target.uuid) return [];
  const tree = [item, ...contentsOf(item, { deep: true })];
  if (tree.some((member) => refuseGmOnlyItem(member))) return [];
  const data = itemTreeData(item, { into, newId: () => globalThis.foundry.utils.randomID() });
  data[0] = editRoot(data[0]);
  const created = await target.createEmbeddedDocuments('Item', data, { keepId: true });
  if (!keepOriginal) await deleteTransferredItems(from, target, tree);
  return created;
}

/**
 * A container dropped from another actor's sheet moves as a tree (the sheet's drop handlers call this when the
 * containers flag is on). Anything else (no container, no actor parent, the same actor) answers undefined: the caller's
 * ordinary drop applies.
 * @param {Item} item the dragged item
 * @param {Actor} target the actor whose sheet it was dropped on
 * @param {string} [place] the id of a container of `target` it landed on, '' for loose
 * @returns {Promise<Item|null|undefined>} the created root, null when refused
 */
export async function dropContainerTree(item, target, place = '') {
  if (!isContainer(item) || item.parent?.documentName !== 'Actor' || item.parent.uuid === target?.uuid) return undefined;
  const [root] = await moveItemTree(item, target, { into: place });
  return root ?? null;
}
