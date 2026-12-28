/**
 * Sprinter RPG: Sourcery importer.
 *
 * The GM picks the official PDFs they own; the engine (`src/sourcery/`) indexes them in this browser with the pdf.js build
 * Foundry serves, resolves the committed recipes, and the window shows a read-only summary (per book: found and the share
 * matched; per kind: how many documents get text). There are no inputs. A clean read is written at once (`readAndImport`);
 * a doubtful one waits for the GM to press Import anyway. `writeImport` writes world compendiums and the world-setting
 * catalog; the provider registers them at the next init.
 *
 * Nothing here blocks the GM (CONTRIBUTING rule 2): text the PDFs do not give imports empty with `flags.sprinter-rpg.sourcery.resolved = false`.
 * The window is GM-only and writes only from the GM's client, so no relay is involved.
 */
import { COGToolApp } from './tool-app.mjs';
import { SYSTEM_ID, SYSTEM_PATH } from '../constants.mjs';
import { PACK_SPECS } from '../content/specs/index.mjs';
import { COG_BOOK_KITS } from '../content/specs/book-kits.mjs';
import { COG_BOX_KINDS } from '../content/specs/box-kinds.mjs';
import { buildIndex } from '../sourcery/indexer.mjs';
import { PdfJsTextSource, openPdfJsDocument } from '../sourcery/pdfjs-source.mjs';
import { compileCanon, WORLD_PACK_PREFIX, BOOKS, CHARACTER_PACK, worldPackId } from '../sourcery/canon.mjs';
import { loadRecipes, loadHubRecipes, loadMapRecipes, loadSheetRecipes } from '../sourcery/recipes.mjs';
import { recognise, planImport, planHubs, summarizePlan } from '../sourcery/import-plan.mjs';
import { recogniseSheets } from '../sourcery/sheet-cells.mjs';
import { planCharacters } from '../sourcery/characters.mjs';
import { buildReport } from '../sourcery/report.mjs';
import { buildCommitSet, buildCatalog, commitImport } from '../sourcery/commit.mjs';
import { bookMapPresence, planBookMapJobs, sceneLinksOf, mapSummary } from '../sourcery/maps/plan.mjs';
import { readBookMaps } from '../sourcery/maps/read.mjs';
import { writeBookMaps } from '../sourcery/maps/write.mjs';
import { bookMapsIO } from '../documents/book-maps/io.mjs';
import { syncCompendiumItemToWorld } from '../data/compendium-sync.mjs';
import { syncImportedItems, importedItemDocuments } from '../sourcery/sync-existing.mjs';
import { outdatedMobs, updateWorldMob } from '../sourcery/sync-mobs.mjs';
import { dialogAnswer } from '../utils/ui/dialog-answer.mjs';
import { SOURCERY_CATALOG_SETTING, SOURCERY_LOADOUTS_SETTING, SOURCERY_BOX_KINDS_SETTING, applySourceryCatalog, readStoredCatalog, readStoredLoadouts, readStoredBoxKinds } from '../content/sourcery-content-provider.mjs';
import { COG_THEME_ID } from '../content/default-content-provider.mjs';
import { contentRegistry } from '../content/registry.mjs';
import { PRIMARY_THEME_SETTING, DISABLED_THEMES_SETTING } from '../content/registry/themes.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { localiseKey } from '../utils/lang-text.mjs';
import { refreshTagIndexAfterImport } from '../utils/tag/tag-index.mjs';
import { launcher } from '../data/launchers.mjs';

const LAUNCHER = launcher('sourcery-importer');

const TPL = `${SYSTEM_PATH}/templates/apps/sourcery-importer`;
const KIND_LABELS = { skill: 'Skills', spell: 'Spells', race: 'Races', class: 'Classes', mob: 'Mobs', gear: 'Items', buff: 'Buffs', debuff: 'Debuffs', achievement: 'Achievements', space: 'Space upgrades', table: 'Tables', deity: 'Deities', patron: 'Patrons', hub: 'Neighborhoods and Quests', character: 'Characters' };
const RENDER_INTERVAL_MS = 250;
const ALL_PARTS = ['header', 'files', 'sources', 'preview', 'footer'];
/** The hook a module fires into to lend its text to an import (`register(source)`; see `registerSource`). Declared in `public-api.mjs`. */
const SOURCES_HOOK = 'sprinter-rpg.sourceryImporterSources';
const MAX_SOURCE_ID = 32;
const STEP_OF_PHASE = { pick: 'choose', indexing: 'reading', preview: 'check', committing: 'writing', done: 'done' };
const DECLINED_LINE = 'You chose not to update the existing compendiums.';
const STAGES = [{ id: 'choose', label: 'Choose PDFs' }, { id: 'read', label: 'Read' }, { id: 'write', label: 'Write' }];
const STAGE_INDEX_OF_STEP = { choose: 0, reading: 1, check: 1, writing: 2, done: 3 };
const STATUS_LABEL = { queued: 'waiting', indexing: 'reading', done: 'read', error: 'could not read' };

const plural = (n, one, many) => (n === 1 ? one : many);

/**
 * What stops an import-on-pick before it writes, and what the Done summary reports as skipped. Nothing blocks the GM
 * (Directive 2): a stop only holds the write until the GM presses Import anyway.
 * `stop` is true when no book was recognised, or a provided book matched below `OTHER_PRINTING_BELOW` or starts
 * differently from the recipes' edition. `concerns` and `skipped` are plain text (the template escapes them).
 * @param {object} summary from `summarizePlan`
 * @param {{ name: string, status: string }[]} files the window's file rows
 * @returns {{ stop: boolean, concerns: string[], skipped: string[] }}
 */
function readConcerns(summary, files = []) {
  const provided = summary.books.filter(b => b.provided);
  const concerns = [];
  if (!provided.length) concerns.push('No rulebook was recognised in the chosen files.');
  for (const b of provided) {
    if (b.low) concerns.push(`${b.label}: matched ${b.pct}%. It may be another printing.`);
    if (b.differs) concerns.push(`${b.label}: ${b.differs} ${plural(b.differs, 'entry starts', 'entries start')} differently from the edition the recipes expect.`);
  }
  const skipped = [
    ...summary.unrecognised.map(u => `Skipped ${u.file}: not a rulebook the system reads.`),
    ...files.filter(f => f.status === 'error').map(f => `Skipped ${f.name}: could not be read.`)
  ];
  return { stop: concerns.length > 0, concerns, skipped };
}

/** One kind's summary line, as the new templates print it (present tense before the write, past tense after). */
function kindLine(k, past) {
  const parts = [k.asked ? `${k.withText} of ${k.asked} ${past ? 'have text' : 'get text'}` : (past ? 'none had text to read' : 'no text to read')];
  if (k.leftOut) parts.push(`${k.leftOut} left out`);
  if (k.waiting) parts.push(`${k.waiting} empty, waiting for a book not provided`);
  if (k.notFound) parts.push(`${k.notFound} empty, not found in the provided book`);
  if (k.noRecipe) parts.push(`${k.noRecipe} empty, not in the system's recipes`);
  if (k.partial) parts.push(`${k.partial} only partly`);
  return parts.join(', ');
}

/** Load the pdf.js build Foundry serves (never bundled). */
export async function loadPdfJs({ importer = (url) => import(url), route = (p) => globalThis.foundry?.utils?.getRoute?.(p) ?? `/${p}` } = {}) {
  // `getRoute` strips a trailing slash, so each file is routed on its own (a routed folder plus a name would join as `buildpdf.mjs`).
  let pdfjs;
  try {
    pdfjs = await importer(route('scripts/pdfjs/build/pdf.mjs'));
  } catch (err) {
    throw new Error(`Could not load pdf.js from the server (${String(err?.message ?? err)}).`, { cause: err });
  }
  if (pdfjs.GlobalWorkerOptions && !pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = route('scripts/pdfjs/build/pdf.worker.mjs');
  return pdfjs;
}

/** The Foundry side of the commit (see `commitImport`). */
function foundryImportIO() {
  const CC = globalThis.foundry?.documents?.collections?.CompendiumCollection ?? globalThis.CompendiumCollection;
  return {
    hasPack: (id) => !!globalThis.game.packs.get(id),
    getPack: async (id) => globalThis.game.packs.get(id),
    listSourceryPackIds: () => [...globalThis.game.packs.keys()].filter(id => id.startsWith(`world.${WORLD_PACK_PREFIX}`)),
    async deletePack(id) {
      const pack = globalThis.game.packs.get(id);
      if (pack?.locked) await pack.configure({ locked: false });
      await pack?.deleteCompendium();
    },
    createPack: ({ name, label, documentName }) => CC.createCompendium({ name, label, type: documentName, packageType: 'world' }),
    async clearPack(pack, { keep = new Set() } = {}) {
      if (pack.locked) await pack.configure({ locked: false });
      const index = await pack.getIndex();
      const ids = [...index.keys()].filter(id => !keep.has(id));
      if (ids.length) await pack.documentClass.deleteDocuments(ids, { pack: pack.collection });
    },
    readDocuments: async (pack) => (await pack.getDocuments()).map(d => d.toObject()),
    // What `readDocuments` would give back for this payload once written: the pack's document class fills every default
    asStored(pack, doc) {
      try {
        return new pack.documentClass(doc).toObject();
      } catch {
        return doc;
      }
    },
    loadCatalog: () => readStoredCatalog(),
    createDocuments: (pack, documentName, docs) => pack.documentClass.createDocuments(docs, { pack: pack.collection, keepId: true, keepEmbeddedIds: true }),
    saveCatalog: (catalog) => globalThis.game.settings.set(SYSTEM_ID, SOURCERY_CATALOG_SETTING, catalog),
    loadLoadouts: () => readStoredLoadouts(),
    saveLoadouts: (store) => globalThis.game.settings.set(SYSTEM_ID, SOURCERY_LOADOUTS_SETTING, store),
    loadBoxKinds: () => readStoredBoxKinds(),
    saveBoxKinds: (store) => globalThis.game.settings.set(SYSTEM_ID, SOURCERY_BOX_KINDS_SETTING, store)
  };
}

const bookLabels = ids => ids.map(id => escapeAttr(BOOKS.find(b => b.id === id)?.label ?? id)).join(', ');

/** The confirm a commit asks when Sourcery compendiums exist: which books the run adds, replaces and keeps. */
export function importConfirmHtml(existing, { added = [], replaced = [], kept = [] } = {}) {
  const rows = [
    added.length ? `<li>Adds: ${bookLabels(added)}</li>` : '',
    replaced.length ? `<li>Replaces what the last import read from: ${bookLabels(replaced)}</li>` : '',
    kept.length ? `<li>Keeps from the last import: ${bookLabels(kept)}</li>` : ''
  ].join('');
  return `<p>${Number(existing.length)} Sourcery compendium(s) already exist. This import adds to them.</p>${rows ? `<ul>${rows}</ul>` : ''}<p>Continue?</p>`;
}

/** The "Update existing items" question: says what the sync keeps. */
function syncConfirmContent(count) {
  const matched = '<p>Items are matched by their compendium id. Nothing changes if you decline.</p>';
  return `<p>Update the world items and the actors' items that came from these ${Number(count)} imported documents to the imported versions?</p>`
    + "<p>The book's names, text, numbers and rows are replaced, including any changes made to them by hand. Play state stays: ranks, Used marks, quantities, equipped, charges, cooldowns, running durations, auras, recipes read or collected, and enchantments.</p>"
    + matched;
}

const MOB_PACK_ID = worldPackId('mobs');

/** The "Update existing mobs" list: one ticked row per mob, with what changes on it. Resolves to the ticked rows' indexes, or null. */
async function askMobs(rows) {
  const list = rows.map(({ actor, changes, tokens }, i) => `<label class="cog-mob-sync-row" style="display:flex;gap:8px;align-items:baseline;margin-bottom:4px;">
      <input type="checkbox" name="mob-${Number(i)}" checked />
      <span><strong>${escapeAttr(actor.name)}</strong>${tokens ? ` (${Number(tokens)} ${plural(tokens, 'token', 'tokens')})` : ''}: ${escapeAttr(changes.join(', '))}</span>
    </label>`).join('');
  return dialogAnswer(await globalThis.foundry.applications.api.DialogV2.wait({
    window: { title: 'Update existing mobs' },
    position: { width: 520 },
    classes: ['cog-dialog'],
    content: `<p>${rows.length} ${plural(rows.length, 'mob in this world differs', 'mobs in this world differ')} from the imported compendium. Update the ticked ones?</p>
      <p>The book's numbers, text, traits and attacks are replaced, including any changes made to them by hand. A mob keeps its name, picture, current HP, gold, running effects and the items you added; its tokens follow it.</p>
      <div style="max-height:50vh;overflow-y:auto;">${list}</div>`,
    buttons: [
      { action: 'update', icon: 'fas fa-check', label: 'Update', default: true, callback: (event, button) => rows.map((_, i) => i).filter(i => button.form.querySelector(`[name="mob-${i}"]:checked`)) },
      { action: 'skip', icon: 'fas fa-times', label: 'Leave them', callback: () => null }
    ],
    rejectClose: false
  }));
}

/**
 * A text source a module registers through the hook: `{ id (up to 32 characters), label?, books: string[], blockFor(entryId, kind), prepare?(), tableFor?(recipe) }`.
 * Returns the sanitised source, or null (the caller warns) for anything else.
 */
function readSource(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { id, label, books, blockFor, prepare, tableFor } = raw;
  if (typeof id !== 'string' || !id.trim() || id.length > MAX_SOURCE_ID) return null;
  if (!Array.isArray(books) || !books.every(b => typeof b === 'string') || typeof blockFor !== 'function') return null;
  if (prepare !== undefined && typeof prepare !== 'function') return null;
  if (tableFor !== undefined && typeof tableFor !== 'function') return null;
  // `books` is read live: a source learns which books it stands for in `prepare()` (it opens its files there).
  return {
    id, label: typeof label === 'string' && label.trim() ? label.trim().slice(0, 60) : id,
    get books() { return Array.isArray(raw.books) ? raw.books.filter(b => typeof b === 'string') : []; },
    blockFor: (entryId, kind) => raw.blockFor(entryId, kind),
    ...(prepare ? { prepare: () => raw.prepare() } : {}),
    // Optional (17.11): the source's rows for one of our table recipes; `planImport` lays them over the PDF's cells.
    ...(tableFor ? { tableFor: (recipe) => raw.tableFor(recipe) } : {})
  };
}

/** Default collaborators; tests pass their own through `options.services`. */
function defaultServices() {
  return {
    loadPdfJs,
    readBytes: async (file) => new Uint8Array(await file.arrayBuffer()),
    fetchJson: async (path) => {
      const res = await fetch(globalThis.foundry?.utils?.getRoute?.(path) ?? `/${path}`);
      return res.ok ? res.json() : null;
    },
    packSpecs: PACK_SPECS,
    io: foundryImportIO,
    mapsIO: bookMapsIO,
    readMaps: readBookMaps,
    applyCatalog: async (catalog) => {
      await applySourceryCatalog(undefined, catalog);
      await refreshTagIndexAfterImport();
    },
    confirm: async (existing, books) => globalThis.foundry.applications.api.DialogV2.confirm({
      window: { title: 'Update Sourcery compendiums' },
      content: importConfirmHtml(existing, books)
    }),
    confirmClose: async (kind) => globalThis.foundry.applications.api.DialogV2.confirm({
      window: { title: kind === 'writing' ? 'Import still writing' : 'Close without importing?' },
      content: kind === 'writing'
        ? '<p>The import is still writing. Close anyway? The compendiums may be left half-written.</p>'
        : '<p>The books you chose have been read but nothing is written. Close anyway?</p>'
    }),
    confirmSync: async (count) => globalThis.foundry.applications.api.DialogV2.confirm({
      window: { title: 'Update existing items' },
      content: syncConfirmContent(count)
    }),
    syncDocument: (doc) => syncCompendiumItemToWorld(doc),
    async listMobs() {
      const books = (await globalThis.game.packs.get(MOB_PACK_ID)?.getDocuments()) ?? [];
      return outdatedMobs(globalThis.game.actors, books.map(b => b.toObject()), { packId: MOB_PACK_ID, scenes: globalThis.game.scenes });
    },
    askMobs,
    updateMob: ({ actor, book }) => updateWorldMob(actor, book, { scenes: globalThis.game.scenes }),
    primaryTheme: () => contentRegistry.getPrimaryThemeId(),
    confirmTheme: async () => globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
      window: { title: 'Primary content theme' },
      content: "<p>Make Rulebook Content the primary theme?</p><p>The primary theme supplies the crawler creator's species, backgrounds and story tables. The world reloads.</p>"
    }) ?? false,
    async setTheme(id) {
      await globalThis.game.settings.set(SYSTEM_ID, PRIMARY_THEME_SETTING, id);
      await globalThis.foundry?.applications?.settings?.SettingsConfig?.reloadConfirm?.({ world: true });
    },
    isThemeOff: (id) => contentRegistry.isThemeOff(id),
    confirmTurnOn: async () => globalThis.foundry?.applications?.api?.DialogV2?.confirm?.({
      window: { title: 'Rulebook Content is turned off' },
      content: '<p>Rulebook Content is turned off. Turn it on and make it the primary theme?</p><p>The world reloads.</p>'
    }) ?? false,
    async turnOnTheme(id) {
      const off = contentRegistry.getDisabledThemeIds().filter((t) => t !== id);
      await globalThis.game.settings.set(SYSTEM_ID, DISABLED_THEMES_SETTING, off);
      await this.setTheme(id);
    },
    // Foundry's helper also works on a plain-http server, where `navigator.clipboard` does not exist.
    writeClipboard: (text) => globalThis.game.clipboard.copyPlainText(text),
    systemVersion: () => globalThis.game?.system?.version ?? '',
    notify: (message, type = 'info') => globalThis.ui?.notifications?.[type]?.(message)
  };
}

export class COGSourceryImporterApp extends COGToolApp {
  static LAUNCHER = LAUNCHER;
  static DEFAULT_OPTIONS = {
    id: 'cog-sourcery-importer',
    classes: ['cog-sheet-window', 'cog-sourcery-importer'],
    window: { title: LAUNCHER.titleKey, icon: LAUNCHER.icon, resizable: true },
    position: { width: 880, height: 720 },
    actions: {
      filesChosen: COGSourceryImporterApp.#onFilesChosen,
      commit: COGSourceryImporterApp.#onCommit,
      copyReport: COGSourceryImporterApp.#onCopyReport,
      startOver: COGSourceryImporterApp.#onStartOver,
      readSourcesOnly: COGSourceryImporterApp.#onReadSourcesOnly
    }
  };

  static PARTS = {
    header: { template: `${TPL}/flow-header.hbs` },
    files: { template: `${TPL}/flow-files.hbs` },
    sources: { template: `${TPL}/flow-sources.hbs` },
    preview: { template: `${TPL}/flow-preview.hbs`, scrollable: [''] },
    footer: { template: `${TPL}/flow-footer.hbs` }
  };

  constructor(options = {}) {
    super(options);
    this.services = { ...defaultServices(), ...(options.services ?? {}) };
    this.sources = [];
    this.sourcesAsked = false;
    this.reset();
  }

  /** Back to the file picker. */
  reset() {
    this.phase = 'pick'; // pick | indexing | preview | committing | done
    this.files = [];
    this.loaded = [];
    this.recognition = null;
    this.plan = null;
    this.canon = null;
    this.recipes = null;
    this.progress = { done: 0, total: 0, label: '' };
    this.mapProgress = null;
    this.result = null;
    this.error = '';
    this.declined = false;
    this.lastRender = 0;
    this.sourceNotes = [];
    this.readySources = [];
  }

  /** Ask the modules once for the text sources they lend: each registers through `register(source)`; a bad one is ignored with a warning. */
  #askSources() {
    if (this.sourcesAsked) return;
    this.sourcesAsked = true;
    const register = (raw) => {
      const source = readSource(raw);
      if (!source || this.sources.some(s => s.id === source.id)) {
        console.warn('Sprinter RPG | Sourcery: a text source was ignored (it needs a new id, books, and a blockFor function).');
        return false;
      }
      this.sources.push(source);
      return true;
    };
    globalThis.Hooks?.callAll?.(SOURCES_HOOK, register);
  }

  /** Await each source's `prepare()` before planning; one that fails is dropped from this read, with a line in the preview. */
  async #prepareSources() {
    this.sourceNotes = [];
    const ready = [];
    for (const source of this.sources) {
      try {
        await source.prepare?.();
        ready.push(source);
      } catch (err) {
        this.sourceNotes.push(`${source.label} could not be read and is left out: ${String(err?.message ?? err).slice(0, 150)}`);
      }
    }
    this.readySources = ready;
  }

  /** Render a part at most every RENDER_INTERVAL_MS while pdf.js reports pages. */
  #throttledRender(parts) {
    const now = Date.now();
    if (now - this.lastRender < RENDER_INTERVAL_MS) return;
    this.lastRender = now;
    this.render({ parts });
  }

  /**
   * The canon characters (10.96): a book that ships characters only (the adventure, 10.96l) is
   * recognised with its recipe, then the pre-gens file is recognised among the files no rulebook
   * took, then each character is built against the hydrated catalog and its sheet's words filled. A problem here never stops the
   * import: `plan.characters` stays absent and the rest of the plan is as ever.
   * 10.96l3: such a book also anchors canon documents only it prints (the adventure's knowledge skill), so the documents are planned
   * again over the merged recognition: they are hydrated and written like any book document, and the characters are built against them.
   */
  async #planCharacters() {
    try {
      const { sheets: sheetFiles } = await loadSheetRecipes(this.services.fetchJson);
      const { recipes: characterRecipes } = await loadRecipes(this.services.fetchJson, { characters: true });
      const anchored = recognise(this.loaded, { ...this.recipes, ...characterRecipes }, this.canon);
      const recognition = recogniseSheets(this.loaded, sheetFiles, anchored);
      const documents = planImport({ loaded: this.loaded, recognition: anchored, canon: this.canon, blockSources: this.readySources });
      const specs = this.services.packSpecs.find(e => e.pack === CHARACTER_PACK.pack)?.specs ?? [];
      const planned = planCharacters({ loaded: this.loaded, recognition, sheetFiles, specs, plan: documents, canon: this.canon, blockSources: this.readySources });
      this.recognition = recognition;
      Object.assign(this.plan, documents, { books: recognition.books, files: recognition.files, ...planned });
    } catch (err) {
      console.warn('Sprinter RPG | The canon characters were not planned:', err);
    }
  }

  /** Index the chosen files one after another (a 684-page book stays in memory only as its index), then plan. */
  async indexFiles(files) {
    this.#askSources();
    this.phase = 'indexing';
    this.error = '';
    this.files = files.map(f => ({ name: f.name, size: f.size ?? 0, status: 'queued', page: 0, pages: 0, error: '' }));
    this.loaded = [];
    await this.render({ parts: ALL_PARTS });
    try {
      const [pdfjs, loadedRecipes] = await Promise.all([this.services.loadPdfJs(), loadRecipes(this.services.fetchJson)]);
      this.recipes = loadedRecipes.recipes;
      await this.#prepareSources();
      this.canon = compileCanon(this.services.packSpecs, { kits: COG_BOOK_KITS, boxKinds: COG_BOX_KINDS });
      for (const [i, file] of files.entries()) {
        const row = this.files[i];
        row.status = 'indexing';
        try {
          const doc = await openPdfJsDocument(pdfjs, await this.services.readBytes(file));
          const source = new PdfJsTextSource(doc, { onProgress: (page, total) => { row.page = page; row.pages = total; this.#throttledRender(['files']); } });
          const index = await buildIndex(source, { keepItems: true });
          await doc.destroy?.();
          this.loaded.push({ file: file.name, index, handle: file });
          row.status = 'done';
        } catch (err) {
          row.status = 'error';
          row.error = String(err?.message ?? err).slice(0, 200);
        }
      }
      this.recognition = recognise(this.loaded, this.recipes, this.canon);
      this.plan = planImport({ loaded: this.loaded, recognition: this.recognition, canon: this.canon, blockSources: this.readySources });
      const { hubs: hubFiles } = await loadHubRecipes(this.services.fetchJson);
      Object.assign(this.plan, { hubFiles, ...planHubs({ loaded: this.loaded, recognition: this.recognition, hubFiles }) });
      await this.#planCharacters();
      await this.#readMaps(pdfjs);
      this.phase = 'preview';
    } catch (err) {
      // Show the failure (header) and mark the rows, instead of leaving them on "queued".
      this.error = String(err?.message ?? err).slice(0, 300);
      for (const row of this.files) if (row.status === 'queued' || row.status === 'indexing') { row.status = 'error'; row.error = 'Not read.'; }
      this.phase = 'pick';
    }
    await this.render({ parts: ALL_PARTS });
  }

  /**
   * Read the book maps (10.94 D3, D5): what the world already holds, then each map still needed from its book, held as encoded
   * pictures until Import. A problem here never stops the import: `plan.maps` stays absent and the hubs link no scene.
   */
  async #readMaps(pdfjs) {
    try {
      const { maps: mapFiles } = await loadMapRecipes(this.services.fetchJson);
      const io = this.services.mapsIO();
      const dir = io.mapsDir();
      const files = await io.listFiles(dir);
      const presence = id => bookMapPresence(id, { scene: io.findScene(id), files, dir });
      const jobs = planBookMapJobs({ mapFiles, hubFiles: this.plan.hubFiles, recognition: this.recognition, hubResults: this.plan.hubResults, presence, canUpload: io.canUpload() });
      this.mapProgress = { done: 0, total: jobs.filter(job => job.state === 'pending').length };
      this.plan.maps = await this.services.readMaps(jobs, {
        pdfjs,
        handles: this.loaded.map(entry => entry.handle),
        readBytes: this.services.readBytes,
        onProgress: (done, total) => { this.mapProgress = { done, total }; this.#throttledRender(['files']); }
      });
    } catch (err) {
      console.warn('Sprinter RPG | Sourcery: reading the book maps failed:', err);
      delete this.plan.maps;
    } finally {
      this.mapProgress = null;
    }
  }

  /** Write the maps after the compendiums (10.94 D6): one Scene per found map, never stopping the import. */
  async #writeMaps() {
    try {
      this.plan.maps = await writeBookMaps(this.plan.maps, this.services.mapsIO(), {
        onProgress: (p) => { this.progress = p; this.#throttledRender(['footer']); }
      });
    } catch (err) {
      console.warn('Sprinter RPG | Sourcery: writing the book maps failed:', err);
    }
  }

  /** Read the chosen files; write them straight away unless the read is doubtful (`readConcerns`). Returns the phase. */
  async readAndImport(files) {
    await this.indexFiles(files);
    if (this.phase === 'preview' && !readConcerns(summarizePlan(this.plan), this.files).stop) await this.writeImport();
    return this.phase;
  }

  /**
   * Write the compendiums and the catalog: Done is rendered before the follow-up offers, so their dialogs open over a
   * window that already says what was written. A declined re-import confirm leaves `declined` set (Check says so).
   */
  async writeImport() {
    if (!this.plan) return null;
    this.phase = 'committing';
    this.declined = false;
    this.progress = { done: 0, total: 0, label: '' };
    await this.render({ parts: ALL_PARTS });
    try {
      const set = buildCommitSet(this.plan, { canon: this.canon, ...(this.plan.maps ? { sceneOf: sceneLinksOf(this.plan.maps) } : {}) });
      const catalog = buildCatalog(this.plan, set);
      this.result = await commitImport(set, catalog, this.services.io(), {
        confirm: this.services.confirm,
        onProgress: (p) => { this.progress = p; this.#throttledRender(['footer']); }
      });
      if (this.result.cancelled) {
        this.declined = true;
        this.phase = 'preview';
      } else {
        if (this.plan.maps) await this.#writeMaps();
        this.phase = 'done';
        this.loaded = [];
        await Promise.resolve(this.services.applyCatalog?.(this.result.catalog ?? catalog)).catch(err => console.warn('Sprinter RPG | Sourcery catalog refresh failed:', err));
        this.services.notify('Sourcery import written and loaded into the catalogs.');
        await this.render({ parts: ALL_PARTS });
        await this.#offerSync(set);
        await this.#offerMobs();
        await this.#offerTheme();
      }
    } catch (err) {
      this.error = String(err?.message ?? err).slice(0, 300);
      this.phase = 'preview';
    }
    await this.render({ parts: ALL_PARTS });
    return this.result;
  }

  /** One confirm after a commit: update world items and actors' embedded items from the imported text. */
  async #offerSync(set) {
    try {
      const count = importedItemDocuments(set).length;
      if (!count || !this.services.confirmSync || !(await this.services.confirmSync(count))) return null;
      const res = await syncImportedItems(set, this.services.syncDocument);
      this.syncResult = res;
      this.services.notify(`Updated ${res.worldItemsUpdated} world item(s) and ${res.itemsUpdated} item(s) on actors.`);
      return res;
    } catch (err) {
      console.warn('Sprinter RPG | Sourcery: updating existing items failed:', err);
      return null;
    }
  }

  /** After a commit: the world's mobs that differ from the written compendium, updated as the GM ticks them. */
  async #offerMobs() {
    const { listMobs, askMobs: ask, updateMob, notify } = this.services;
    try {
      const rows = (await listMobs?.()) ?? [];
      const picked = rows.length ? await ask(rows) : null;
      if (!picked?.length) return;
      for (const i of picked) await updateMob(rows[i]);
      notify(`Updated ${picked.length} ${plural(picked.length, 'mob', 'mobs')} in this world.`);
    } catch (err) {
      console.warn('Sprinter RPG | Sourcery: updating existing mobs failed:', err);
    }
  }

  /**
   * One confirm after a commit, only when `cog` (where the imported packs register) is not the primary theme. When `cog`
   * is turned off the question is "turn it on and make it primary" instead, and it takes `cog` off the off list too.
   */
  async #offerTheme() {
    try {
      if (this.services.isThemeOff?.(COG_THEME_ID)) {
        if (!this.services.confirmTurnOn || !(await this.services.confirmTurnOn())) return false;
        await this.services.turnOnTheme(COG_THEME_ID);
        return true;
      }
      if (!this.services.primaryTheme || this.services.primaryTheme() === COG_THEME_ID) return false;
      if (!this.services.confirmTheme || !(await this.services.confirmTheme())) return false;
      await this.services.setTheme(COG_THEME_ID);
      return true;
    } catch (err) {
      console.warn('Sprinter RPG | Sourcery: making the content theme primary failed:', err);
      return false;
    }
  }

  /** @override Closing a read that was not written, or a write in progress, asks first (a confirm, never a block). */
  async close(options = {}) {
    const kind = this.phase === 'preview' ? 'check' : this.phase === 'committing' ? 'writing' : null;
    if (kind && !options.confirmed && !(await this.services.confirmClose(kind))) return this;
    return super.close(options);
  }

  /** The stored catalog as the "in this world now" line reads it: the books text was imported from, and when. */
  #worldNow() {
    const catalog = readStoredCatalog();
    const books = catalog.books.filter(b => b.own).map(b => BOOKS.find(x => x.id === b.id)?.label ?? b.id);
    if (!books.length) return null;
    const when = new Date(catalog.importedAt);
    const date = Number.isNaN(when.getTime()) ? '' : when.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    return { books, date };
  }

  /** The stage strip: each stage `done`, `current`, `warning` (the stopped read) or `todo`. */
  #stageSteps() {
    const at = STAGE_INDEX_OF_STEP[STEP_OF_PHASE[this.phase] ?? 'choose'];
    return STAGES.map((stage, i) => {
      const state = i < at ? 'done' : i > at ? 'todo' : this.phase === 'preview' ? 'warning' : 'current';
      return { ...stage, state, isCurrent: state === 'current' || state === 'warning' };
    });
  }

  /** The footer line while the compendiums are written. */
  #writingLine() {
    const { done, total, label } = this.progress;
    return label ? `Writing ${label}${total ? ` (${done} of ${total})` : ''}` : 'Writing the compendiums…';
  }

  /** The line under the stage strip while the files are read. */
  #stageLine() {
    if (this.phase !== 'indexing') return '';
    const current = this.files.find(f => f.status === 'indexing');
    if (current) return `Reading ${current.name}…`;
    if (this.mapProgress) return `Reading the maps… (${this.mapProgress.done} of ${this.mapProgress.total})`;
    return this.files.every(f => f.status === 'queued') ? "Preparing the system's content…" : 'Matching the books…';
  }

  /** @override */
  async _prepareContext(options) {
    this.#askSources();
    const context = await super._prepareContext(options);
    const plan = this.plan;
    const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
    Object.assign(context, {
      phase: this.phase,
      isPick: this.phase === 'pick',
      isDone: this.phase === 'done',
      error: this.error,
      files: this.files.map(f => ({ ...f, statusLabel: STATUS_LABEL[f.status] ?? f.status, sizeLabel: `${(f.size / 1048576).toFixed(1)} MB`, pct: pct(f.page, f.pages), isIndexing: f.status === 'indexing', isError: f.status === 'error' })),
      progressPct: pct(this.progress.done, this.progress.total),
      hasPlan: !!plan
    });
    if (plan) {
      context.summary = this.#summaryContext(plan);
      context.unrecognised = context.summary.unrecognised;
      context.alsoMatched = context.summary.alsoMatched;
    }
    this.#flowContext(context, plan);
    return context;
  }

  /** Fields the window's flow templates read. */
  #flowContext(context, plan) {
    const pastTense = this.phase === 'done';
    const read = plan ? readConcerns(summarizePlan(plan), this.files) : { stop: false, concerns: [], skipped: [] };
    const concerns = this.phase === 'preview' ? [...read.concerns, ...(this.declined ? [DECLINED_LINE] : [])] : [];
    Object.assign(context, {
      step: STEP_OF_PHASE[this.phase] ?? 'choose',
      stageLine: this.#stageLine(),
      concerns,
      skipped: pastTense ? read.skipped : [],
      stopReason: concerns.join(' '),
      worldNow: this.#worldNow(),
      stageSteps: this.#stageSteps(),
      footerEmpty: this.phase === 'pick' || this.phase === 'indexing',
      writingLine: this.phase === 'committing' ? this.#writingLine() : '',
      doneLine: pastTense && plan ? `Imported. ${context.summary.totals.withText} of ${context.summary.totals.asked} documents have their text; the compendiums are ready.` : '',
      keptRowsLine: pastTense && this.result?.keptRows > 0 ? localiseKey('COG.Content.SourceryKeptRows', { count: this.result.keptRows }) : '',
      pastTense,
      kindRows: plan ? context.summary.kinds.map(k => ({ ...k, line: kindLine(k, pastTense) })) : [],
      mapRows: plan?.maps ? mapSummary(plan.maps) : [],
      ...this.#sourcesContext(plan)
    });
  }

  /** The text sources part: which are registered, the button that reads without PDFs, the lines a failed source left, and per kind how much came from them. */
  #sourcesContext(plan) {
    const labels = (plan?.sources ?? []).map(s => s.label).join(', ');
    const sourceRows = (plan ? summarizePlan(plan).fieldsByKind : []).filter(k => k.fromModule || k.mixed).map(k => {
      const book = Math.max(0, k.fromBook - k.fromModule - k.mixed);
      return { kind: k.kind, line: `${KIND_LABELS[k.kind] ?? k.kind}: ${k.fromModule + k.mixed} ${plural(k.fromModule + k.mixed, 'field', 'fields')} from ${labels}, ${book} from the book only` };
    });
    return {
      sourceList: this.sources.map(s => ({ id: s.id, label: s.label })),
      hasSources: this.sources.length > 0,
      canReadSourcesOnly: this.phase === 'pick' && this.sources.length > 0,
      sourceNotes: this.sourceNotes,
      sourceRows
    };
  }

  /** The read-only summary, with the kind labels the template shows. */
  #summaryContext(plan) {
    const summary = summarizePlan(plan);
    return { ...summary, kinds: summary.kinds.map(k => ({ ...k, label: KIND_LABELS[k.kind] ?? k.kind })) };
  }

  /* ---- actions (this === app) ---- */

  static async #onFilesChosen(event, target) {
    const files = [...(target.files ?? [])].filter(f => /\.pdf$/i.test(f.name));
    if (!files.length) {
      this.error = 'Choose at least one PDF file.';
      await this.render({ parts: ALL_PARTS });
      return;
    }
    await this.readAndImport(files);
  }

  /** Copy a plain-text report (ids, states and counts only) to the clipboard. */
  static async #onCopyReport() {
    if (!this.plan) return;
    try {
      await this.services.writeClipboard(buildReport(this.plan, { version: this.services.systemVersion?.() ?? '', keptRows: this.result?.keptRows ?? 0 }));
      this.services.notify('Report copied.');
    } catch {
      this.services.notify('Could not copy', 'warn');
    }
  }

  static async #onCommit() {
    await this.writeImport();
  }

  /** Read the registered text sources with no PDF chosen. */
  static async #onReadSourcesOnly() {
    await this.readAndImport([]);
  }

  static async #onStartOver() {
    this.reset();
    await this.render({ parts: ALL_PARTS });
  }
}
