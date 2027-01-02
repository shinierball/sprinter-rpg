/**
 * tools/official-import/foundry/built-for.mjs
 * PLAN 18.5 (design D1 a). The version of the system this importer was built for. The build (`scripts/build.mjs`) replaces the
 * placeholder below with `system.json`'s version; in the source tree it stays a placeholder, which the loader refuses. Imports
 * nothing: the loader must load when the system's files have moved.
 */
export const BUILT_FOR = '@@BUILT_FOR@@';
