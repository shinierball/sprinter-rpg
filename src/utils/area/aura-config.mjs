/**
 * Where an item keeps its aura settings. Every aura reader asks here instead of reading `system.area` itself,
 * so one rule decides the place for each item type. An item may be a document, a source or a `{ type, system }` stand-in.
 */

const AREA_ROOT = 'area';
const GEAR_AURA_ROOT = 'aura';
const NO_AURA = Object.freeze({});

/** The system key holding an item's aura settings: `'aura'` on gear (its `area` is only its attack's shape), `'area'` on a spell or skill. */
export function auraRootOf(item) {
  return item?.type === 'gear' ? GEAR_AURA_ROOT : AREA_ROOT;
}

/** An item's aura block (the object under `auraRootOf(item)`), or a shared frozen empty object when it has none. */
export function auraConfigOf(item) {
  const block = item?.system?.[auraRootOf(item)];
  return block && typeof block === 'object' ? block : NO_AURA;
}

/** The key of the checkbox that switches an item's aura on, inside its aura block: `hasAura` on gear, `hasArea` on a spell or skill. */
export function auraSwitchKeyOf(item) {
  return item?.type === 'gear' ? 'hasAura' : 'hasArea';
}

/** True when the item's aura (gear) or area (spell, skill) is switched on. */
export function isAuraSwitchedOn(item) {
  const block = auraConfigOf(item);
  return (item?.type === 'gear' ? block.hasAura : block.hasArea) === true;
}
