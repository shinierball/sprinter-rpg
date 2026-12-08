/**
 * Where an item keeps its aura settings: `system.aura` on gear, spell and Skill. Every aura reader asks here instead of
 * reading the block itself. An item may be a document, a source or a `{ type, system }` stand-in.
 */

/** The item types that carry an aura block (`system.aura`). */
export const AURA_BLOCK_TYPES = Object.freeze(new Set(['gear', 'spell', 'skill']));
/** The key inside the aura block that switches it on (`isAuraSwitchedOn` reads the literal `.hasAura`, which the schema-field reader scan needs). */
export const AURA_SWITCH_KEY = 'hasAura';
const NO_AURA = Object.freeze({});

/** An item's aura block, `system.aura`, or a shared frozen empty object when it has none. */
export function auraConfigOf(item) {
  const block = item?.system?.aura;
  return block && typeof block === 'object' ? block : NO_AURA;
}

/** True when the item's aura block is switched on (`aura.hasAura === true`). */
export function isAuraSwitchedOn(item) {
  return auraConfigOf(item).hasAura === true;
}

/**
 * The block an aura pulse reads its effects from (healing, cleansing, periodic damage, buffs, debuffs, pulse conditions): the
 * aura when it is on, else the area (a placed zone's pulse, which reaches the same functions).
 */
export function pulseConfigOf(item) {
  if (isAuraSwitchedOn(item)) return auraConfigOf(item);
  const area = item?.system?.area;
  return area && typeof area === 'object' ? area : NO_AURA;
}
