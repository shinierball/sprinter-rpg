/**
 * tools/official-import/foundry/source.mjs
 * PLAN 17.7b (design D8.2a.5 S6). Registers the official modules' text with the system's Sourcery importer
 * window through its declared hook: the window asks, the source opens this browser's sealed bundle in `prepare()` (17.2's
 * ticket; the bundle is read, not spent, so the scenes and art parts can still use it) and lends one block per document.
 */
import { IMPORTER_MODULE_ID } from '../engine/ids.mjs';
import { readMatchFile } from '../engine/match.mjs';
import { createBlockSource } from '../engine/block-source.mjs';
import { openOfficialBundle } from './bundle-io.mjs';
import { openTicketOrHeld } from './held-bundle.mjs';

/** The system's hook for a text source (declared in its public API). */
const SOURCES_HOOK = 'sprinter-rpg.sourceryImporterSources';

async function loadRecipe(name) {
  const res = await fetch(globalThis.foundry.utils.getRoute(`modules/${IMPORTER_MODULE_ID}/recipes/${name}.match.json`));
  if (!res.ok) throw new Error(`the ${name} recipe could not be fetched`);
  return readMatchFile(await res.json());
}

/** Lend the source to every Sourcery importer window that opens. */
export function registerBlockSource() {
  Hooks.on(SOURCES_HOOK, (register) => {
    // GM only (design D7 H8), asked when the hook fires: `game.user` does not exist yet when this script is evaluated.
    if (!globalThis.game?.user?.isGM) return;
    register(createBlockSource({
      open: () => openTicketOrHeld(() => openOfficialBundle()),
      loadRecipe,
      parse: (html) => new DOMParser().parseFromString(html, 'text/html'),
    }));
  });
}
