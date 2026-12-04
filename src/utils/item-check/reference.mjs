/**
 * src/utils/item-check/reference.mjs
 * How the check judges a reference a stored item carries (a Skill, spell, buff or debuff named by a row, a list or an
 * outcome). The engine reads such a reference by identifier alone (`findCatalogEntry`); `resolveReference` also finds a
 * catalog entry by its name, which suits a draft (item-from-words rewrites the name to the identifier before it stores
 * anything) and nothing stored. So a name that resolves is a finding of its own, not a pass.
 */
import { finding } from './registry.mjs';
import { resolveReference } from '../item-from-words/check-references.mjs';

/**
 * @param {string[]} kinds catalog kinds the reference may name (one match in any kind is enough)
 * @param {*} raw the stored reference
 * @param {{ find?: Function, list?: Function }} resolve the catalog reads
 * @returns {{ state: 'blank'|'ok'|'by-name'|'unresolved', kind?: string, identifier?: string }}
 */
function referenceState(kinds, raw, resolve) {
  const results = kinds.map((kind) => ({ kind, found: resolveReference(kind, raw, resolve) }));
  if (results.every((r) => r.found.status === 'blank')) return { state: 'blank' };
  if (results.some((r) => r.found.status === 'found' && !r.found.byName)) return { state: 'ok' };
  const named = results.find((r) => r.found.status === 'found');
  if (named) return { state: 'by-name', kind: named.kind, identifier: named.found.identifier };
  return { state: 'unresolved' };
}

/**
 * The findings for one stored reference: the caller's own "unresolved" finding when no catalog has it, and
 * `row.reference-by-name` when the engine would not find it because it is typed as a name.
 * @param {string[]} kinds
 * @param {*} raw
 * @param {{ resolve: object }} ctx
 * @param {string} path where on the item
 * @param {() => import('./registry.mjs').Finding} unresolved builds the caller's finding for a reference nothing has
 * @returns {Array<import('./registry.mjs').Finding>}
 */
export function referenceFindings(kinds, raw, ctx, path, unresolved) {
  const { state, kind, identifier } = referenceState(kinds, raw, ctx.resolve);
  if (state === 'unresolved') return [unresolved()];
  if (state === 'by-name') return [finding('row.reference-by-name', 'warning', path, { kind, ref: String(raw).trim(), identifier })];
  return [];
}
