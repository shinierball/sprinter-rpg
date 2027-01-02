/**
 * tools/official-import/foundry/importer.mjs
 * PLAN 18.5: this is the body `main.mjs` held before the load guard; `main.mjs` imports it after `init` (loader.mjs), so it also works
 * when it is evaluated after `init` or after `ready`. PLAN 17.1 skeleton, 17.4 adds the importer window: a GM-only button in the Compendium sidebar header (as the exporter's), and
 * `game.modules.get('sprinter-official-import').api.openImporter()`; `api.convertFlags()` is the one-time conversion of flags an earlier build stored in the system's scope (6571, convert-flags.mjs). The module also exposes the id of the system it loaded into,
 * which shows in a live world that the system import resolved to the installed system.
 */
import { SYSTEM_ID } from '#system/src/constants.mjs';
import { IMPORTER_MODULE_ID } from '../engine/ids.mjs';
import { SprinterOfficialImporterApp } from './importer-app.mjs';
import { registerBlockSource } from './source.mjs';
import { convertImportedFlags } from './convert-flags.mjs';

const BUTTON_CLASS = 'sprinter-official-import';

const openImporter = () => SprinterOfficialImporterApp.open();

function addButton(html) {
  if (!game.user?.isGM || html.querySelector(`.${BUTTON_CLASS}`)) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = BUTTON_CLASS;
  button.textContent = 'Scenes and art from the modules';
  button.addEventListener('click', () => { openImporter(); });
  (html.querySelector('.header-actions') ?? html.querySelector('.directory-header') ?? html).append(button);
}

registerBlockSource();
Hooks.on('renderCompendiumDirectory', (_app, html) => addButton(html instanceof HTMLElement ? html : html[0]));
// Imported after `init` (18.5): a Compendium directory already on screen has missed its render hook, and `ready` may be past.
const shown = globalThis.ui?.sidebar?.tabs?.compendium?.element ?? globalThis.ui?.compendium?.element;
if (shown instanceof HTMLElement) addButton(shown);
function exposeApi() {
  const mod = game.modules.get(IMPORTER_MODULE_ID);
  // `convertFlags`: the pre-6571 conversion; the next release deletes it (Question 6759 a).
  if (mod) mod.api = Object.freeze({ systemId: SYSTEM_ID, openImporter, convertFlags: convertImportedFlags });
}
if (game.ready) exposeApi();
else Hooks.once('ready', exposeApi);
