/**
 * tools/official-import/engine/recipe-modules.mjs
 * PLAN 18.5 (design D8). Which module versions a recipe was drafted against: the top-level `modules: [{ id, version }]` of a
 * recipe file. The reader that takes the key out of a parsed file and the text a re-drafted recipe writes it as (the comparison
 * with the installed modules is `recipe-stale.mjs`, which needs `match.mjs`, which reads this file). Pure: no Foundry globals. A version is a string of digits and dots; an id is a package id.
 */
/** A package id as Foundry spells it (lowercase letters, digits and hyphens); the one rule for every module id here, a bundle's and a recipe's. Anything else is never put in a URL. */
export const MODULE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** A module version: dotted numbers with an optional prerelease word (`1.0.3`, `2.1.0-beta.2`). */
export const MODULE_VERSION_PATTERN = /^\d+(?:\.\d+){0,3}(?:-[0-9A-Za-z.-]{1,32})?$/;
/** No recipe is drafted against more modules than the publisher has. */
const MAX_MODULES = 16;

const isRecord = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The `modules` of one parsed recipe file. Absent is fine (`[]`); a malformed or repeated item is dropped with one problem line.
 * @param {*} raw the parsed recipe file
 * @returns {{ modules: { id: string, version: string }[], problems: string[] }}
 */
export function readRecipeModules(raw) {
  const list = isRecord(raw) ? raw.modules : undefined;
  if (list === undefined) return { modules: [], problems: [] };
  if (!Array.isArray(list)) return { modules: [], problems: ['match file modules is not a list'] };
  const problems = [];
  const modules = [];
  for (const item of list.slice(0, MAX_MODULES)) {
    const ok = isRecord(item) && typeof item.id === 'string' && MODULE_ID_PATTERN.test(item.id) && typeof item.version === 'string' && MODULE_VERSION_PATTERN.test(item.version);
    if (!ok) { problems.push('match file has a malformed modules item, ignored'); continue; }
    if (modules.some((m) => m.id === item.id)) { problems.push(`${item.id}: duplicate modules item ignored`); continue; }
    modules.push({ id: item.id, version: item.version });
  }
  if (list.length > MAX_MODULES) problems.push('match file has too many modules, the rest ignored');
  return { modules, problems };
}

/** The `modules` of a read bundle (`bundle.modules`), sanitised as a recipe's are. */
export const bundleModules = (bundle) => readRecipeModules({ modules: bundle?.modules }).modules;

/**
 * The recipe file's `"modules"` member as text, with its trailing newline, for a recipe writer to put between `"version"`
 * and `"entries"`: one item a line, like the entries. Nothing (an empty string) when there are none.
 * @param {{ id: string, version: string }[]} modules
 */
export function formatModulesMember(modules) {
  const clean = readRecipeModules({ modules }).modules;
  if (!clean.length) return '';
  return `  "modules": [\n${clean.map((m) => `    ${JSON.stringify({ id: m.id, version: m.version })}`).join(',\n')}\n  ],\n`;
}

/**
 * The modules a re-drafted recipe records: the fresh ones (the bundle's, or the installed ones), or, when there are none, the ones
 * the file on disk already holds, so a draft from a bundle with no module list does not drop the key.
 * @param {{ id: string, version: string }[]} fresh
 * @param {*} previousRaw the parsed file on disk, or undefined
 */
export const draftedModules = (fresh, previousRaw) => (fresh.length ? fresh : readRecipeModules(previousRaw).modules);
