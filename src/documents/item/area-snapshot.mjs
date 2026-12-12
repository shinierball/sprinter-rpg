/**
 * An area item's data carried on its Use card (12.47, Question 5069 a). Using the last unit of a consumable deletes the
 * item, and the card's Place Area button used to look the item up and find nothing. The button now carries a trimmed
 * snapshot of the item (`data-area-item`), and the action builds a detached item from it when the lookup finds none.
 * A card saved before 12.47 has no snapshot and keeps the lookup alone.
 */

/**
 * The item's data as the button carries it: what the area geometry, rank breaks, tags and duration read, without the
 * description text. Null when the item cannot give its data.
 * @param {Item} item
 * @returns {{ _id: string, name: string, type: string, img: string, system: object }|null}
 */
export function areaItemSnapshot(item) {
  if (typeof item?.toObject !== 'function') return null;
  const { _id, name, type, img, system } = item.toObject();
  if (!system || typeof system !== 'object') return null;
  const { description: _description, ...rest } = system;
  return { _id, name, type, img, system: rest };
}

/**
 * A detached item (never saved) built from a button's snapshot, held by `actor`.
 * @param {string|undefined} raw the `data-area-item` attribute value
 * @param {Actor|null} actor the holder, so `item.parent` and the owner's area bonuses read as they did
 * @returns {Item|null} null when the attribute is absent or unreadable
 */
export function itemFromAreaSnapshot(raw, actor) {
  if (!raw || !globalThis.CONFIG?.Item?.documentClass) return null;
  let data;
  try { data = JSON.parse(raw); } catch { return null; }
  if (!data || typeof data !== 'object' || typeof data.system !== 'object' || !data.system) return null;
  return new globalThis.CONFIG.Item.documentClass(data, { parent: actor ?? null });
}
