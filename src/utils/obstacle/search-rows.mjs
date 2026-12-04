/**
 * The rows the Search window offers beside a found obstacle (Open, Pick lock, Disarm...). The window lists what each
 * row's `appliesTo` says fits the obstacle and calls its `run` when pressed, so a feature or a module adds a row without
 * editing the window. Core entries: none here; each feature registers its own.
 */

const ID_PATTERN = /^[a-z][a-z0-9_.-]*$/;

/**
 * @typedef {{
 *   id: string, label: string,
 *   appliesTo: (target: object, ctx: object) => boolean,
 *   run: (actor: object, target: object, ctx: object) => unknown
 * }} SearchRowDef
 */
/** @type {Record<string, SearchRowDef>} The registry. `CONFIG.COG.searchRows === SEARCH_ROWS`. */
export const SEARCH_ROWS = {};

/**
 * Add a row to the Search window. `appliesTo` may be left out for a row that always applies.
 * @param {{ id: string, label: string, appliesTo?: SearchRowDef['appliesTo'], run: SearchRowDef['run'] }} def
 * @returns {boolean} false, with a console warning, when refused
 */
export function registerSearchRow(def) {
  const id = def?.id;
  const label = typeof def?.label === 'string' ? def.label.trim() : '';
  const why = typeof id !== 'string' || !ID_PATTERN.test(id) ? 'the id is not valid'
    : !label ? 'a label is required'
      : typeof def.run !== 'function' ? 'run is required'
        : null;
  if (why) {
    console.warn(`Sprinter RPG | Search row ${String(id)} was not registered: ${why}.`);
    return false;
  }
  SEARCH_ROWS[id] = { id, label, appliesTo: typeof def.appliesTo === 'function' ? def.appliesTo : () => true, run: def.run };
  return true;
}
