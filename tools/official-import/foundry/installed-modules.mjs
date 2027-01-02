/**
 * tools/official-import/foundry/installed-modules.mjs
 * Design 18 D7 H1. Which of the publisher's modules are installed on this server, and at what version: read from each module's own
 * `modules/<id>/module.json` (a module that is installed but switched off still counts). The core takes an injected `fetchFn`, so a
 * test needs no Foundry; `listInstalledModules` is the glue over the page's `fetch` and Foundry's route. The bundle reader's installed-modules
 * check (engine/fetch-bundle.mjs) calls it, and so may the window (which says when a recipe was made for another version).
 */
import { MODULE_ID_PATTERN } from '../engine/recipe-modules.mjs';

/** A module's `module.json` is a few KB; a larger answer is not one. */
const MAX_MANIFEST_CHARS = 1024 * 1024;

/**
 * @param {string[]} ids module ids (any id that is not a plain id is skipped, never put in a URL)
 * @param {{ fetchFn: (url: string) => Promise<{ ok: boolean, text: () => Promise<string> }>, resolveUrl?: (path: string) => string }} io
 * @returns {Promise<{ id: string, version: string }[]>} one entry per id that is installed, in the order given; the manifest's own `id` must match
 */
export async function readInstalledModules(ids, { fetchFn, resolveUrl = (p) => p }) {
  const out = [];
  for (const id of [...new Set(ids)]) {
    if (typeof id !== 'string' || !MODULE_ID_PATTERN.test(id)) continue;
    try {
      const res = await fetchFn(resolveUrl(`modules/${id}/module.json`));
      if (!res.ok) continue;
      const text = await res.text();
      if (text.length > MAX_MANIFEST_CHARS) continue;
      const manifest = JSON.parse(text);
      if (manifest?.id === id && typeof manifest.version === 'string') out.push({ id, version: manifest.version });
    } catch { /* not installed, or not a module.json */ }
  }
  return out;
}

/** The same over this page: `fetch` and Foundry's route (which adds a server's route prefix). */
export const listInstalledModules = (ids) => readInstalledModules(ids, {
  fetchFn: (url) => fetch(url),
  resolveUrl: (path) => globalThis.foundry.utils.getRoute(path),
});
