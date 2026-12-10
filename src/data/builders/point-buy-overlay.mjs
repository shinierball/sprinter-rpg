/**
 * src/data/builders/point-buy-overlay.mjs
 * What the advanced builder changed in a race or class the studio began: the studio's `system` overlay (the point-buy
 * compiler deep-merges `spec.system` over its result, see point-buy-payload.mjs). Nothing is compiled back into point-buy
 * rows (GEMINI.md Principle 3, 10.57 Question 3906 a): the studio's own spec rides beside the draft unchanged, and this
 * is the one thing that comes back.
 */

import { deepEqual } from '../../utils/migrations/migrate-tree.mjs';

/**
 * The overlay for the way back: each top-level `system` key of the draft that is not what the studio's build compiled to,
 * with the draft's whole value (arrays and scalars replace, as `mergeOverlay` replaces them). Both arguments are in the
 * draft host's shape (`ItemDraftHost#toSpec().system`), so a draft nobody touched gives `{}`; the result is the same on a
 * second round trip with no edits.
 * @param {object} base the build compiled without its overlay, in the draft host's shape (recorded at the switch)
 * @param {object} draftSystem the draft's `system`
 * @returns {object} a new object of cloned values
 */
export function overlayFromDraft(base, draftSystem) {
  const overlay = {};
  for (const [key, value] of Object.entries(draftSystem ?? {})) {
    if (!deepEqual(value, base?.[key])) overlay[key] = structuredClone(value);
  }
  return overlay;
}
