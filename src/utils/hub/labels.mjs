/**
 * src/utils/hub/labels.mjs
 * The names of the hubs (neighborhoods and quests) by tag (10.78 D3). A hub's key may be an opaque id, so a hub tag's
 * label is the hub's name: `src/documents/hub/find.mjs` fills this map (`setHubLabels`) at `ready` and when a journal
 * is created, renamed or deleted, and `getTagDefinition` reads it (`hubLabelOf`). A leaf: it imports nothing, so the
 * data layer may read it.
 */

/** @type {Map<string, string>} `neighborhood.night-market` -> "Night Market" */
let labels = new Map();

/**
 * Replace the whole map.
 * @param {Map<string, string>} map hub tag -> hub name
 */
export function setHubLabels(map) {
  labels = map instanceof Map ? new Map(map) : new Map();
}

/**
 * @param {string} tag a hub tag
 * @returns {string} the hub's name, or '' when no hub has that tag
 */
export function hubLabelOf(tag) {
  return labels.get(String(tag ?? '')) ?? '';
}
