/**
 * tools/official-import/exporter/export.mjs
 * PLAN 17.2 (design D1.5). The exporter module: runs in a world of the official system, reads the
 * official packs through Foundry's API and writes the bundle. On https or localhost it seals the bundle and uploads it to
 * `worlds/<this world>/sprinter-export/<random>.json`; the key never reaches the server: it stays in a `localStorage` ticket and is
 * shown as `<path>#<key>` to copy. On any other address it cannot seal, so it downloads the unsealed file to the browser and uploads nothing.
 * Writes no document, setting, flag or socket message: its only writes are the bundle (uploaded or downloaded), the tombstones of
 * earlier bundles and the ticket. Imports engine/ only (the system of this world is not sprinter-rpg).
 */
import { EXPORTER_MODULE_ID, OFFICIAL_SYSTEM_ID } from '../engine/ids.mjs';
import { buildBundle, exportablePacks } from '../engine/bundle.mjs';
import { sealBundle, canSeal, defaultSealEnv } from '../engine/seal.mjs';
import { formatTicket, ticketRecord, TICKET_STORAGE_KEY } from '../engine/ticket.mjs';
import { filePickerIo, writeBundleFile } from '../engine/export-files.mjs';

const BUTTON_CLASS = 'sprinter-official-export';
const filePicker = () => globalThis.foundry?.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;

/** Plain summaries of the active modules and every pack, for `exportablePacks`. */
function summaries() {
  const modules = [...game.modules.values()].map((m) => ({
    id: m.id, active: !!m.active, version: m.version ?? m.manifest?.version ?? '',
    systems: [...(m.relationships?.systems ?? [])].map((r) => r.id),
  }));
  const packs = [...game.packs.values()].map((p) => ({
    packageType: p.metadata.packageType, packageName: p.metadata.packageName, name: p.metadata.name,
    system: p.metadata.system, type: p.metadata.type, collection: p.collection,
  }));
  return { modules, packs };
}

/** The result window: the paste string in a read-only field and a copy button. Built as DOM text, never as typed HTML. */
function showTicket({ ticket, path, count, bytes, tombstoned, failed }) {
  const wrap = document.createElement('div');
  const line = (text) => { const p = document.createElement('p'); p.textContent = text; wrap.append(p); };
  line(`Exported ${count} documents (${(bytes / 1048576).toFixed(1)} MB, sealed) to ${path}.`);
  if (tombstoned.length) line(`Earlier bundles overwritten: ${tombstoned.length}.`);
  if (failed.length) line(`Earlier bundles that could not be overwritten: ${failed.length}; delete the sprinter-export folder by hand.`);
  line('The importer in a Sprinter world in this browser finds the ticket by itself. In another browser, paste this string there:');
  const field = document.createElement('input');
  field.type = 'text';
  field.readOnly = true;
  field.value = ticket;
  field.className = `${BUTTON_CLASS}-ticket`;
  wrap.append(field);
  return foundry.applications.api.DialogV2.prompt({
    window: { title: 'Export for Sprinter' },
    content: '<div class="sprinter-official-export-result"></div>',
    render: (_event, dialog) => dialog.element.querySelector('.sprinter-official-export-result')?.append(wrap),
    ok: { label: 'Copy and close', callback: () => game.clipboard.copyPlainText(ticket) },
    rejectClose: false,
  });
}

/** Hand the plain bundle to the browser as a download (Foundry's own helper); nothing is uploaded and no ticket is kept. */
async function downloadBundle({ json, exportedAt, count }) {
  const filename = `sprinter-export-${exportedAt.slice(0, 10)}.json`;
  foundry.utils.saveDataToFile(json, 'application/json', filename);
  ui.notifications.info(`Downloaded ${count} documents as ${filename}. This address is not a secure context, so the bundle was not uploaded. In the importer, read it from the file button; delete the file when you are done.`);
  return { path: null, ticket: null, sealed: false, downloaded: filename };
}

/**
 * Export every official pack of the active official modules. Returns the written path, or (on a non-secure context) the name of the downloaded file.
 * @returns {Promise<{ path: string|null, ticket: string|null, sealed: boolean, downloaded?: string }|null>}
 */
export async function exportBundle() {
  if (!game.user?.isGM) throw new Error('Only a GM can export.');
  const env = defaultSealEnv();
  const sealed = canSeal(env);
  const { modules, packs } = summaries();
  const chosen = exportablePacks(modules, packs, OFFICIAL_SYSTEM_ID);
  if (!chosen.packs.length) { ui.notifications.warn('No active module of this system has packs to export.'); return null; }
  ui.notifications.info(`Reading ${chosen.packs.length} packs...`);
  const read = [];
  let count = 0;
  for (const meta of chosen.packs) {
    const docs = (await game.packs.get(meta.collection).getDocuments()).map((d) => d.toObject());
    count += docs.length;
    read.push({ moduleId: meta.packageName, name: meta.name, type: meta.type, docs });
  }
  const exportedAt = new Date().toISOString();
  const bundle = buildBundle({
    exportedAt, modules: chosen.modules, packs: read,
    foundry: { generation: game.release?.generation, build: game.release?.build },
    system: { id: game.system.id, version: game.system.version },
  });
  const json = JSON.stringify(bundle);
  // H2 (design D7): this address cannot seal (no `crypto.subtle`), so the bundle never goes up: it is downloaded, and the importer reads it from its file button.
  if (!sealed) return downloadBundle({ json, exportedAt, count });
  const out = await sealBundle(json, env);
  const written = await writeBundleFile({ io: filePickerIo(filePicker()), text: out.text, getRandomValues: env.getRandomValues, worldId: game.world.id });
  const ticket = formatTicket({ path: written.path, key: out.key });
  localStorage.setItem(TICKET_STORAGE_KEY, ticketRecord({ path: written.path, key: out.key, exportedAt, modules: chosen.modules }));
  await showTicket({ ticket, path: written.path, count, bytes: out.text.length, tombstoned: written.tombstoned, failed: written.failed });
  return { path: written.path, ticket, sealed: true };
}

function addButton(html) {
  if (!game.user?.isGM || html.querySelector(`.${BUTTON_CLASS}`)) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = BUTTON_CLASS;
  button.textContent = 'Export for Sprinter';
  button.addEventListener('click', () => { exportBundle().catch((err) => { console.error(err); ui.notifications.error(`Export failed: ${err.message}`); }); });
  (html.querySelector('.header-actions') ?? html.querySelector('.directory-header') ?? html).append(button);
}

Hooks.on('renderCompendiumDirectory', (_app, html) => addButton(html instanceof HTMLElement ? html : html[0]));
Hooks.once('ready', () => {
  const mod = game.modules.get(EXPORTER_MODULE_ID);
  if (mod) mod.api = Object.freeze({ exportBundle });
});
