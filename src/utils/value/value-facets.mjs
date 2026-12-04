/**
 * Value facets: the registry of what prices an item. A facet reads plain item data (`{ type, system }`) and returns the
 * entries that make its worth: a priced effect (`{ source, label, bonusLevel, category, use?, uses? }`), a base or fixed
 * price (`{ source, label, use: 'base'|'fixed', gold, plain? }`) or an unpriced one (`{ source, label, unpriced: true }`).
 * Modifier rows are priced by the `appraise` hook of their row kind instead; a facet covers what is not a modifier row
 * (grants, outcomes, base and fixed prices, the ledger), and lets a module price an item by its own tag. Pure module.
 *
 * A definition is `{ id, order?, appraise(data, ctx) => Array<entry>|null }`. `CONFIG.COG.valueFacets` is the same keyed
 * object once the public API wires it.
 */

const ID_PATTERN = /^[A-Za-z][\w.-]*$/;
const MODULE_ORDER = 100;

/** The registry keyed by id. */
const FACETS = {};

/** The module's own registry, which `CONFIG.COG.valueFacets` is set to. */
export const VALUE_FACETS = FACETS;

/** The registry in use: the one on `CONFIG.COG.valueFacets` when set, else the module's own. */
function liveRegistry() {
  return globalThis.CONFIG?.COG?.valueFacets ?? FACETS;
}

/**
 * Register (or replace) a facet. A bad definition is refused with a warning.
 * @param {{ id: string, order?: number, appraise: Function }} def
 * @returns {boolean}
 */
export function registerValueFacet(def) {
  const problem = !def || typeof def !== 'object' ? 'the definition is not an object'
    : typeof def.id !== 'string' || !ID_PATTERN.test(def.id) ? 'the id is not a valid facet id'
      : typeof def.appraise !== 'function' ? 'appraise is not a function'
        : def.order !== undefined && !Number.isFinite(Number(def.order)) ? 'order must be a number' : '';
  if (problem) {
    console.warn(`Sprinter RPG | registerValueFacet refused "${def?.id}": ${problem}.`);
    return false;
  }
  liveRegistry()[def.id] = { id: def.id, order: def.order === undefined ? MODULE_ORDER : Number(def.order), appraise: def.appraise };
  return true;
}

/** Every facet that has a usable `appraise`, by `order` then id. A bad entry written straight into the registry is skipped. */
export function valueFacetsInOrder() {
  return Object.entries(liveRegistry())
    .filter(([, facet]) => facet && typeof facet.appraise === 'function')
    .map(([id, facet]) => ({ id, order: Number.isFinite(Number(facet.order)) ? Number(facet.order) : MODULE_ORDER, appraise: facet.appraise }))
    .sort((a, b) => (a.order - b.order) || a.id.localeCompare(b.id));
}
