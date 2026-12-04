/**
 * The nested inventory (12.36): containers and what they hold, as the inventory table's view. Pure view building over the
 * sorted gear and loot of one actor; the sheet instance keeps which containers are open.
 *
 * - The All view lists a Containers group first (the loose containers, each followed by its held rows when open) and the
 *   category groups hold loose items that are not containers.
 * - A category tab lists that category's held items too, flat, each with an "in Chest › Sack" chip.
 */
import { isContainer, containerOf, containerKindLabel, heldPath, holdsWithin } from '../../utils/gear/containers.mjs';
import { groupItemsByCategory } from '../../utils/gear/item-category.mjs';
import { langText } from '../../utils/lang-text.mjs';

const text = langText({
  'COG.Container.Badge': 'CONTAINER',
  'COG.Container.GroupLabel': 'Containers',
  'COG.Container.InChip': 'in {path}',
  'COG.Container.Count': '{count} items',
  'COG.Container.CountOne': '1 item'
});

/** The Containers group: first in the All view. */
const CONTAINERS_GROUP = Object.freeze({ id: 'containers', icon: 'fa-solid fa-box-archive', isGear: false });

/** The deepest indent class (`cog-held-depth-1` to `-3`); deeper rows use the last. */
const MAX_DEPTH_CLASS = 3;

/** Whether an item sits in a container that exists, with no cycle in its chain (a cycle's members read as loose). */
function isHeld(item) {
  const seen = new Set([item.id]);
  for (let at = containerOf(item); at; at = containerOf(at)) {
    if (seen.has(at.id)) return false;
    seen.add(at.id);
  }
  return Boolean(containerOf(item));
}

/**
 * @param {Array<object>} items gear and loot rows of the actor, already sorted as the table sorts
 * @param {Set<string>} open the ids of the containers shown open
 * @returns {{ groups: Array<object>, tabGroups: Array<object>, chips: Record<string, string> }}
 *   `groups`: the All view (Containers first, then the categories of loose non-containers); `tabGroups`: the same
 *   categories with held items included (a category tab); `chips`: the "in ..." label of every held item by id
 */
export function prepareContainers(items, open) {
  const held = items.filter(isHeld);
  const heldIds = new Set(held.map((item) => item.id));
  const direct = (container) => held.filter((item) => containerOf(item)?.id === container.id);

  const rowsOf = (container, depth, seen) => {
    const rows = [];
    for (const item of direct(container)) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      rows.push({ item, depth, depthClass: `cog-held-depth-${Math.min(depth, MAX_DEPTH_CLASS)}`, isGear: item.type === 'gear' });
      if (isContainer(item) && open.has(item.id)) rows.push(...rowsOf(item, depth + 1, seen));
    }
    return rows;
  };

  const containers = items.filter(isContainer);
  // The documents outlive a render: every row is set each time, so an item that stopped being a container shows no container view
  for (const item of items) {
    item.isGearRow = item.type === 'gear';
    item.containerView = null;
  }
  for (const container of containers) {
    const count = direct(container).length;
    const isOpen = open.has(container.id);
    container.containerView = {
      kind: containerKindLabel(container),
      badge: text('COG.Container.Badge'),
      count,
      countLabel: count === 1 ? text('COG.Container.CountOne') : text('COG.Container.Count', { count }),
      open: isOpen,
      // The held rows that follow a loose container, flattened with their depth; a held container's own rows are inside it
      rows: isOpen && !heldIds.has(container.id) ? rowsOf(container, 1, new Set([container.id])) : []
    };
  }
  // The "Move to..." control shows when there is somewhere to go: out of a container, or into one it does not hold
  for (const item of items) item.canMoveToContainer = heldIds.has(item.id) || containers.some((other) => !holdsWithin(other, item));

  const chips = {};
  for (const item of held) chips[item.id] = text('COG.Container.InChip', { path: heldPath(item).join(' › ') });

  const plain = items.filter((item) => !isContainer(item));
  const loose = groupItemsByCategory(plain.filter((item) => !heldIds.has(item.id)));
  const withHeld = groupItemsByCategory(plain);
  const looseContainers = containers.filter((item) => !heldIds.has(item.id));
  const containerGroup = looseContainers.length ? [{ ...CONTAINERS_GROUP, label: text('COG.Container.GroupLabel'), items: looseContainers }] : [];
  return {
    groups: [...containerGroup, ...loose],
    tabGroups: [...containerGroup, ...withHeld],
    chips
  };
}
