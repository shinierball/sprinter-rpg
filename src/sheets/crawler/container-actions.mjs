/**
 * The inventory's container controls (12.36): where a drop lands, the routing of an own row dropped on a row, and the
 * "Move to..." dialog. Reads and writes only through the engine (`utils/gear/containers.mjs`,
 * `documents/item/container-moves.mjs`).
 */
import { isContainer, containerOf, heldPath, holdsWithin } from '../../utils/gear/containers.mjs';
import { moveIntoContainer, takeOutOfContainer } from '../../documents/item/container-moves.mjs';
import { promptChoicePicks } from '../../utils/ui/choice-picker.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.Container.MoveTitle': 'Move {name}',
  'COG.Container.MoveLabel': 'Move to',
  'COG.Container.MoveLoose': 'Loose in the inventory',
  'COG.Container.MoveConfirm': 'Move'
});

/** The row a drop event landed on, as an item of `actor`, or null. */
function dropRowItem(actor, event) {
  const id = event?.target?.closest?.('[data-item-id]')?.dataset?.itemId;
  return id ? (actor.items.get(id) ?? null) : null;
}

/**
 * The container a drop lands in: the container whose row it was dropped on, the container of the held row it was dropped
 * on, else '' (loose).
 * @param {Actor} actor
 * @param {Event} event
 * @returns {string} a container item id, or ''
 */
export function dropPlace(actor, event) {
  const row = dropRowItem(actor, event);
  if (!row) return '';
  return isContainer(row) ? row.id : (containerOf(row)?.id ?? '');
}

/** Creation data for a dropped gear or loot item landing in `place` (a container id, '' for loose). */
export function withPlace(data, place) {
  return { ...data, system: { ...data.system, containedIn: place } };
}

/**
 * An own row dropped on the inventory: onto a container row it goes in, onto a held row into that row's container, onto a
 * loose row it comes out (if held) and takes that row's place. Nothing else changes.
 * @param {{ actor: Actor, _onSortItem: Function }} sheet
 * @param {DragEvent} event
 * @param {Item} item the dragged item, owned by the sheet's actor
 * @returns {Promise<*>}
 */
export async function dropOwnItem(sheet, event, item) {
  const target = dropRowItem(sheet.actor, event);
  if (!target || target.id === item.id) return sheet._onSortItem(event, item);
  const holder = isContainer(target) ? target : containerOf(target);
  if (holder) {
    // Already there: a drop on a sibling row only re-sorts
    if (containerOf(item)?.id === holder.id && target !== holder) return sheet._onSortItem(event, item);
    if (containerOf(item)?.id === holder.id) return item;
    await moveIntoContainer(item, holder);
    return item;
  }
  if (containerOf(item)) await takeOutOfContainer(item);
  return sheet._onSortItem(event, item);
}

/**
 * The places an item can be moved to: the loose inventory, then every container of its actor that is not the item or
 * inside it, nested ones as "Chest › Sack".
 * @param {Actor} actor
 * @param {Item} item
 * @param {string} looseLabel the loose option's label
 * @returns {Array<{ value: string, label: string }>}
 */
function containerChoices(actor, item, looseLabel) {
  const options = [...actor.items]
    .filter((other) => isContainer(other) && !holdsWithin(other, item))
    .map((other) => ({ value: other.id, label: [...heldPath(other), other.name].join(' › ') }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return [{ value: '', label: looseLabel }, ...options];
}

/**
 * The "Move to..." dialog of an inventory row.
 * @param {Actor} actor
 * @param {Item} item
 * @returns {Promise<boolean>} whether anything moved
 */
export async function promptMoveToContainer(actor, item) {
  const candidates = containerChoices(actor, item, text('COG.Container.MoveLoose'));
  if (candidates.length < 2 && !containerOf(item)) return false;
  const picks = await promptChoicePicks({
    title: text('COG.Container.MoveTitle', { name: item.name }),
    entries: [{ key: 'container', label: text('COG.Container.MoveLabel'), candidates }],
    confirmLabel: text('COG.Container.MoveConfirm')
  });
  if (!picks) return false;
  const to = picks.container ?? '';
  if (to === (containerOf(item)?.id ?? '')) return false;
  if (!to) return takeOutOfContainer(item);
  return moveIntoContainer(item, actor.items.get(to));
}
