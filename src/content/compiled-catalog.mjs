/**
 * src/content/compiled-catalog.mjs
 * The catalog a build resolves references against with no content registry: every Skill, spell, buff, debuff and item the
 * specs compile to, book documents included (an import brings those into a world). The build-time completeness check
 * (`build:packs`) and the character build (`characters-build.mjs`) read the same resolver. Same match rule as the content
 * registry's `findCatalogEntry`: `_id`, `id` or `system.identifier`, exactly; never a name.
 */
import { compilePackSpecs } from '../data/builders/item-payload.mjs';

/** Document type to catalog kind. Gear and loot are both `items`, as the registry's catalog calls them. */
const CATALOG_TYPES = Object.freeze({ skill: 'skills', spell: 'spells', buff: 'buffs', debuff: 'debuffs', gear: 'items', loot: 'items', race: 'races', class: 'classes' });

/** Whether a compiled document is the one a reference names: its `_id`, `id` or `system.identifier`, exactly (never a name). */
export const catalogMatch = (def, ref) => def._id === ref || def.id === ref || (!!def.system?.identifier && def.system.identifier === ref);

/**
 * @param {Array<{ specs: object[] }>} entries `PACK_SPECS`, or any list of entries of that shape
 * @returns {{ find: (kind: string, ref: string) => object|null, list: (kind: string) => object[] }}
 */
export function compiledCatalogResolver(entries) {
  const byKind = new Map([...new Set(Object.values(CATALOG_TYPES))].map((kind) => [kind, []]));
  for (const entry of entries) {
    if (!entry.specs?.some((spec) => CATALOG_TYPES[spec?.type])) continue;
    for (const payload of compilePackSpecs(entry, { warnings: [] })) {
      const kind = CATALOG_TYPES[payload?.type];
      if (kind) byKind.get(kind).push(payload);
    }
  }
  const list = (kind) => byKind.get(kind) ?? [];
  const find = (kind, ref) => (typeof ref === 'string' && ref
    ? list(kind).find((def) => catalogMatch(def, ref)) ?? null
    : null);
  return { find, list };
}
