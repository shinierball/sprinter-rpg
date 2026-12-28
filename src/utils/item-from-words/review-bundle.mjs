/**
 * src/utils/item-from-words/review-bundle.mjs
 * What the review window does to a bundle: check it again with some documents left out. A document left out is removed from the
 * bundle the checker sees, so what referred to it is an unresolved reference again (to pick, or to leave as a note). Indexes
 * stay the bundle's own, so a section keeps its place when another is left out. Pure.
 */
import { checkBundle } from './check-bundle.mjs';

/**
 * @param {{ summary?: string, unexpressed?: string[], documents: object[] }} bundle from `parseBundle`
 * @param {Set<number>} omitted the indexes of the documents left out
 * @param {{ resolve?: object }} [options] the catalog reads `checkBundle` takes
 * @returns {ReturnType<typeof checkBundle>} as `checkBundle` returns it, over every document: `entries[i]` is the bundle's document `i`
 *   (an omitted one has `omitted: true` and no `check`), `order` and each warning's path use the bundle's indexes, and each entry has its `name`
 */
export function checkReviewBundle(bundle, omitted, { resolve } = {}) {
  const documents = Array.isArray(bundle?.documents) ? bundle.documents : [];
  const kept = documents.map((doc, index) => index).filter((index) => !omitted.has(index));
  const result = checkBundle({ ...bundle, documents: kept.map((index) => documents[index]) }, { resolve });
  const entries = documents.map((doc, index) => {
    const at = kept.indexOf(index);
    const name = typeof doc?.name === 'string' ? doc.name : '';
    if (at < 0) return { index, type: doc?.type ?? '', identifier: doc?.identifier ?? '', name, check: null, omitted: true, broken: null, tier: -1 };
    return { ...result.entries[at], index, name };
  });
  const warnings = result.warnings.map((warning) => ({ ...warning, path: warning.path.replace(/^documents\[(\d+)\]/, (whole, n) => `documents[${kept[Number(n)]}]`) }));
  return { ...result, entries, order: result.order.map((at) => kept[at]), warnings };
}
