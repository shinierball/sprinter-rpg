/**
 * src/utils/hub/scenario-entry.mjs
 * A scenario group's `entry` (10.95 D2.1, D5): `<list>:<rowId>`, one row of this hub's `npcs`, `bosses`, `items` or `traps`.
 * Pure: nothing here reads a document.
 */

/** The hub lists a group's `entry` may name. */
export const SCENARIO_ENTRY_LISTS = Object.freeze(['npcs', 'bosses', 'items', 'traps']);

/**
 * @param {unknown} text e.g. `npcs:n2`
 * @returns {{ list: string, id: string }|null} null for a blank value, one with no row id, or an unknown list
 */
export function parseScenarioEntry(text) {
  const value = typeof text === 'string' ? text : '';
  const at = value.indexOf(':');
  if (at < 0) return null;
  const list = value.slice(0, at);
  const id = value.slice(at + 1);
  return SCENARIO_ENTRY_LISTS.includes(list) && id ? { list, id } : null;
}

/** The stored text of an entry: `scenarioEntryValue('npcs', 'n2')` is `npcs:n2`. */
export function scenarioEntryValue(list, id) {
  return `${list}:${id}`;
}

/** The row of that list with that id in a hub's `system`, or null. */
export function entryRowOf(system, entry) {
  const parsed = parseScenarioEntry(entry);
  const list = parsed ? system?.[parsed.list] : null;
  return (Array.isArray(list) ? list.find((row) => row?.id === parsed.id) : null) ?? null;
}
