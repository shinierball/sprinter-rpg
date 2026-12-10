/**
 * src/apps/point-builder/overlay-sections.mjs
 * Which `system` keys each studio section compiles to, so a section whose key the advanced builder replaced (the spec's
 * `system` overlay) can show "Set in Advanced" and be given back with "Clear".
 * A section owns the keys it is the main source of: the stats and skills sections own `grants`, the perk sections own
 * the modifier lists they add rows to. A key no section owns (`description`, `tags`, ...) is listed on its own.
 */

import { PERK_ROW_PATHS, fieldOf } from '../../utils/character/perk-rows.mjs';

/** The lists a benefit, detriment or custom perk adds rows to, apart from `grants`, `requirements` and `tags`. */
const PERK_LISTS = Object.freeze(Object.keys(PERK_ROW_PATHS).map(fieldOf).filter((key) => !['grants', 'requirements', 'tags'].includes(key)));

/** The section ids in the order the templates draw them (`data-section`), each with its owned keys. */
const OVERLAY_SECTIONS = Object.freeze([
  Object.freeze({ id: 'identity', keys: Object.freeze(['heritage', 'size', 'archetypes', 'requirements']) }),
  Object.freeze({ id: 'stats', keys: Object.freeze(['grants', 'drBonus']) }),
  Object.freeze({ id: 'skills', keys: Object.freeze(['grants']) }),
  Object.freeze({ id: 'benefits', keys: PERK_LISTS }),
  Object.freeze({ id: 'detriments', keys: PERK_LISTS }),
  Object.freeze({ id: 'perks', keys: PERK_LISTS }),
  Object.freeze({ id: 'effects', keys: Object.freeze(['grantedEffects']) })
]);

/**
 * What an overlay locks in a studio.
 * @param {object|undefined} overlay the spec's `system` overlay
 * @returns {{ sections: Record<string, string[]>, extras: string[], keys: string[] }} the locked sections (id to the overlay keys that lock it),
 *   the overlay keys no section owns, and every overlay key
 */
function overlayLocks(overlay) {
  const keys = overlay && typeof overlay === 'object' && !Array.isArray(overlay) ? Object.keys(overlay) : [];
  const sections = {};
  const owned = new Set();
  for (const section of OVERLAY_SECTIONS) {
    const held = section.keys.filter((key) => keys.includes(key));
    if (held.length) sections[section.id] = held;
    for (const key of section.keys) owned.add(key);
  }
  return { sections, extras: keys.filter((key) => !owned.has(key)), keys };
}

/**
 * The studio's template context for an overlay: `sectionLocks` (section id to `{ keys }`, the keys space-separated for the
 * Clear button), `overlayExtras` (keys no section owns) and `overlayOutside` (every overlay key, for the budget readout).
 * @param {object} spec the studio's spec
 */
export function overlayContext(spec) {
  const { sections, extras, keys } = overlayLocks(spec.system);
  return {
    sectionLocks: Object.fromEntries(Object.entries(sections).map(([id, held]) => [id, { keys: held.join(' ') }])),
    overlayExtras: extras.map((key) => ({ key })),
    overlayOutside: keys
  };
}

/** Make a locked section read-only: everything in it but its banner is inert (the pointer rule alone would leave the keyboard in). */
export function lockSections(root) {
  for (const section of root.querySelectorAll('.cog-section-locked')) {
    for (const child of section.children) if (!child.classList.contains('cog-section-lock')) child.setAttribute('inert', '');
  }
}
