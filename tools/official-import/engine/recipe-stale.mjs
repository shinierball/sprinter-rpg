/**
 * tools/official-import/engine/recipe-stale.mjs
 * PLAN 18.5 (design D8), pure part of the importer window's stale-recipe line "recipes made for V1, your module is V2: N of M
 * documents found by id, K by name". Wired by row 18.5b: the importer window reads the installed modules (18.4) and prints each line.
 * Pure: no Foundry globals.
 */
import { officialDocumentOf } from './match.mjs';

/**
 * The stale-recipe report of D8: per module the recipe names, what version it was drafted against, what is installed, and (for
 * a document recipe) how many of that module's entries the bundle finds by `_id` and by name. `line` is null when the recipe and
 * the module are the same version (nothing to say).
 * @param {{ id: string, version: string }[]} recipeModules `readMatchFile(...).modules`
 * @param {{ id: string, version: string }[]} installed the modules installed on this server
 * @param {{ entries?: object[], index?: ReturnType<import('./match.mjs').indexBundle> }} [found] the recipe's entries and `indexBundle(bundle)`; omitted: no counts
 * @returns {{ id: string, recipe: string, installed: string|null, stale: boolean, total: number, byId: number, byName: number, missing: number, line: string|null }[]}
 */
export function staleRecipeReport(recipeModules, installed, { entries = [], index = null } = {}) {
  const have = new Map((installed ?? []).map((m) => [m.id, m.version]));
  return (recipeModules ?? []).map(({ id, version }) => {
    const now = have.get(id) ?? null;
    const mine = entries.filter((e) => e.module === id);
    let byId = 0;
    let byName = 0;
    if (index) {
      for (const e of mine) {
        if (index.byKey.has(`${e.module}.${e.pack}.${e.doc}`)) byId += 1;
        else if (officialDocumentOf(index, e)) byName += 1;
      }
    }
    const total = mine.length;
    const counts = index && total ? `: ${byId} of ${total} documents found by id, ${byName} by name` : '';
    const line = now === version ? null
      : now === null ? `Recipes made for ${version}, this module is not installed.`
        : `Recipes made for ${version}, your module is ${now}${counts}.`;
    return { id, recipe: version, installed: now, stale: now !== version, total, byId, byName, missing: index ? total - byId - byName : 0, line };
  });
}
