/**
 * src/utils/item-from-words/check-references.mjs
 * Resolving a draft's reference to a catalog entry (step doc 7.43 section 2.5). An exact identifier first; else the one
 * catalog entry whose name slugs to the same identifier. The name step runs at authoring time, under review: nothing at
 * run time reads a name (Principle 2). Pure.
 */
import { catalogEntries, findCatalogEntry } from '../../content/catalog-lookup.mjs';
import { itemIdentifier, slugifyIdentifier } from '../identifier.mjs';
import { PENDING_TYPES } from './draft-fields.mjs';

/** The catalog reads `checkDraft` uses when the caller gives none: `find(kind, ref)` by identifier, `list(kind)` for names. */
export const DEFAULT_RESOLVER = Object.freeze({ find: findCatalogEntry, list: catalogEntries });

/** The Item types a catalog kind holds in the world (a box is a `loot` Item, so `box` is not a type of its own). A kind not listed has no world Items. */
const WORLD_ITEM_TYPES = Object.freeze(Object.fromEntries(Object.entries(PENDING_TYPES).map(([kind, types]) => [kind, types.filter((type) => type !== 'box')])));

/** The GM's own Items of a catalog kind, as plain `{ _id, name, type, system: { identifier } }`; one with no identifier is skipped (nothing could refer to it). */
function worldEntries(kind) {
  const types = WORLD_ITEM_TYPES[kind];
  if (!types || !globalThis.game?.items) return [];
  const out = [];
  for (const item of globalThis.game.items) {
    const identifier = String(item?.system?.identifier ?? '').trim();
    if (!identifier || !types.includes(item.type)) continue;
    out.push({ _id: item._id ?? item.id, name: item.name, type: item.type, system: { identifier } });
  }
  return out;
}

/**
 * The entries a reference may name: the world's own Items of the kind first, then the catalog's (`base`), one per identifier
 * with the world's winning, as play resolves a grant (`resolveGrantDocument` looks in `game.items` before the catalog).
 * @param {string} kind catalog kind
 * @param {(kind: string) => object[]} [base] the catalog reader (default `catalogEntries`; a picker passes `offeredEntries`)
 * @returns {object[]}
 */
export function worldFirstEntries(kind, base = catalogEntries) {
  const world = worldEntries(kind);
  if (!world.length) return base(kind) ?? [];
  const taken = new Set(world.map((def) => def.system.identifier));
  return [...world, ...(base(kind) ?? []).filter((def) => !taken.has(def?.system?.identifier))];
}

/**
 * Whether a uuid names a document. True where nothing can be told: `fromUuidSync` is not there at all, or it throws (Foundry
 * throws for a document embedded in a compendium one, which it cannot read without loading); a uuid that names nothing gives null.
 */
function namesDocument(uuid) {
  if (typeof globalThis.fromUuidSync !== 'function') return true;
  try {
    return !!globalThis.fromUuidSync(uuid);
  } catch {
    return true;
  }
}

/** The reads `checkDraft` uses when the caller gives none: `DEFAULT_RESOLVER` over the world's Items first, and `uuid(uuid)`: whether a link names a document. */
export const WORLD_RESOLVER = Object.freeze({
  find: (kind, ref) => (typeof ref === 'string' && ref ? worldEntries(kind).find((def) => def.system.identifier === ref) : null) ?? findCatalogEntry(kind, ref),
  list: (kind) => worldFirstEntries(kind),
  uuid: namesDocument
});

/**
 * @param {string} kind catalog kind (`skills`, `spells`, `buffs`, `debuffs`)
 * @param {*} raw what the draft wrote: an identifier or a plain name
 * @param {{ find?: Function, list?: Function }} [resolver] `find(kind, ref)` returns a definition or null, `list(kind)` all of them
 * @returns {{ status: 'blank' }|{ status: 'found', identifier: string, byName: boolean, name: string }|{ status: 'unresolved', ref: string }}
 */
export function resolveReference(kind, raw, resolver = DEFAULT_RESOLVER) {
  const ref = typeof raw === 'string' || typeof raw === 'number' ? String(raw).trim() : '';
  if (!ref) return { status: 'blank' };
  const find = resolver.find ?? DEFAULT_RESOLVER.find;
  const list = resolver.list ?? DEFAULT_RESOLVER.list;
  const exact = find(kind, ref);
  if (exact) return { status: 'found', identifier: itemIdentifier(exact) || ref, byName: false, name: String(exact.name ?? '') };
  const slug = slugifyIdentifier(ref);
  if (!slug) return { status: 'unresolved', ref };
  const named = (list(kind) ?? []).filter((def) => slugifyIdentifier(def?.name) === slug);
  const identifiers = new Set(named.map((def) => itemIdentifier(def)));
  if (identifiers.size !== 1) return { status: 'unresolved', ref };
  const [identifier] = identifiers;
  return { status: 'found', identifier, byName: true, name: String(named[0].name ?? '') };
}
