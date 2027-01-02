/**
 * tools/official-import/foundry/importer-app.mjs
 * PLAN 17.4 (design D6, D1.3). The importer window, scenes part and (17.6) the art part: read the sealed bundle (this
 * browser's ticket, or a pasted string), preview what each of our book maps would become, write, then spend the bundle.
 * GM only. Nothing is written until the GM presses Import; a failed or cancelled import keeps the bundle and the ticket.
 */
import { COGToolApp } from '#system/src/apps/tool-app.mjs';
import { readMatchFile, indexBundle } from '../engine/match.mjs';
import { staleRecipeReport } from '../engine/recipe-stale.mjs';
import { listInstalledModules } from './installed-modules.mjs';
import { IMPORTER_MODULE_ID } from '../engine/ids.mjs';
import { planOfficialScenes, sceneSummary, writeOfficialScenes } from '../engine/scenes.mjs';
import { planOfficialTokens, tokenSummary, placeOfficialTokens } from '../engine/tokens.mjs';
import { officialScenesIO, loadMapEntries, missingArtPaths } from './scenes-io.mjs';
import { planOfficialArt, resolveArt, artSummary, writeOfficialArt } from '../engine/art.mjs';
import { officialTokensIO, tokenSceneOf } from './tokens-io.mjs';
import { listModuleArt, loadArtWorld, officialArtIO } from './art-io.mjs';
import { fileTooLarge } from '../engine/fetch-bundle.mjs';
import { openOfficialBundle, openOfficialBundleFile, spendOfficialBundle } from './bundle-io.mjs';
import { holdBundle } from './held-bundle.mjs';
import { pastedKey } from '../engine/ticket.mjs';
import { journalActions, journalContext, loadJournalPartial, writeJournalsNow } from './journals-part.mjs';
import { ART_KINDS } from '../engine/art-kinds.mjs';

const TEMPLATE = `modules/${IMPORTER_MODULE_ID}/foundry/templates/importer.hbs`;
/** The recipe files as `recipes/` names them: the match recipes end `.match.json`, the unmatched list is plain `unmatched.json`. */
const RECIPE_FILES = Object.freeze({ unmatched: 'unmatched.json' });
const recipePath = (name) => `modules/${IMPORTER_MODULE_ID}/recipes/${RECIPE_FILES[name] ?? `${name}.match.json`}`;

/** A match recipe, read through the defensive reader. */
async function loadMatches(name) {
  const res = await fetch(globalThis.foundry.utils.getRoute(recipePath(name)));
  if (!res.ok) throw new Error(`the ${name} recipe could not be fetched`);
  return readMatchFile(await res.json());
}
const loadSceneMatches = () => loadMatches('scenes');

/**
 * The row states that keep the bundle after "Import scenes" (Question H7-11 a): a `failed` write, and the refusals a second run can
 * mend (`missing-art`: copy the art; `no-map`: register our map). `not-in-bundle` and `bad-art` are the bundle's own and do not.
 */
export const BUNDLE_KEEPING_STATES = Object.freeze(['failed', 'missing-art', 'no-map']);

/** How many rows of each bundle-keeping state; `{}` when none (so the bundle may be spent). */
export const keepReasons = (plan) => Object.fromEntries(BUNDLE_KEEPING_STATES
  .map((state) => [state, plan.filter((p) => p.state === state).length]).filter(([, n]) => n > 0));

/** What the Done view says about the bundle: spent, kept (a failure, a mendable refusal or the GM's choice) or not overwritable. */
export const doneLines = (written, spent, journalFailed = 0) => {
  const why = keepReasons(written);
  const lines = [];
  if (journalFailed) lines.push(`${journalFailed} journal write(s) failed; the bundle was kept so you can run it again.`);
  if (why.failed) lines.push(`${why.failed} scene(s) failed; the bundle was kept so you can run it again.`);
  if (why['missing-art']) lines.push(`${why['missing-art']} scene(s) were refused for missing pictures; the bundle was kept: copy the art and run it again.`);
  if (why['no-map']) lines.push(`${why['no-map']} scene(s) were refused for having no map recipe; the bundle was kept: register our map and run it again.`);
  if (lines.length) return lines;
  if (spent?.ok) lines.push('The bundle was spent: the file on the server is now an empty marker and the ticket is gone.');
  else if (spent) lines.push(`The bundle could not be overwritten; delete the worlds/<world>/sprinter-export folder by hand.`);
  else lines.push('The bundle was kept for another run.');
  return lines;
};

/**
 * "Import" (17.23, D5): the order of work, apart from Foundry. Scenes first, then journals (each only when ticked), then the bundle is
 * spent once, and only when neither part left a reason to keep it (`keepReasons` of the scenes written, a journal write that failed
 * or threw) and the keep box is clear. A scene write that throws propagates: nothing after it runs and the bundle is kept.
 * `io`: `writeScenes()` -> the written rows, `writeJournals()` -> `{ failed, ... }`, `spend()` -> the spend result or null.
 * @returns {Promise<{ plan: object[]|null, journals: object|null, journalFailed: number, journalError: string, spent: object|null, lines: string[] }>}
 */
export async function runBundleImport({ choices, io }) {
  const plan = choices.scenes ? await io.writeScenes() : null;
  let journals = null;
  let journalFailed = 0;
  let journalError = '';
  if (choices.journals) {
    try {
      journals = await io.writeJournals();
      journalFailed = journals?.failed ?? 0;
    } catch (err) {
      console.error(err);
      journalFailed = 1;
      journalError = `journals write failed: ${err?.message ?? err}`;
    }
  }
  const keeping = Object.keys(keepReasons(plan ?? [])).length > 0 || journalFailed > 0;
  const spent = keeping || choices.keep ? null : await io.spend();
  return { plan, journals, journalFailed, journalError, spent, lines: doneLines(plan ?? [], spent, journalFailed) };
}

/**
 * The "From the installed modules" section's context (17.23): needs no bundle. `plan` is the last art preview or null;
 * `artMatched` counts the matched documents of a kind that can carry art; `noArtYet` those of them the installed modules hold no
 * picture for: no entry in the art recipe, or an entry that records there is none (both null when the recipes could not be read).
 */
export function artSection({ plan = null, entries = null, documentMatches = null } = {}) {
  const art = plan ? artSummary(plan) : null;
  const read = !!entries && !!documentMatches;
  const pictured = new Set((entries ?? []).filter((e) => !e.none).map((e) => e.id));
  const matched = read ? documentMatches.filter((d) => ART_KINDS[d.kind]) : [];
  return { art, artMatched: read ? matched.length : null, noArtYet: read ? matched.filter((d) => !pictured.has(d.id)).length : null, canApplyArt: !art || art.writable };
}

/**
 * The stale-recipe lines (D8, 18.5b): one per (module, recipe version) across every recipe the window read, so recipes that name the
 * same module at the same version share one line. Only the documents recipe carries counts (its entries are the ones found by
 * `_id` or name in the bundle); a line of another recipe has none. `installed` null (not read) or no recipe module: no lines.
 * A report, never a refusal: the window proceeds.
 * @param {{ documents?: { modules: object[], entries: object[] }, others?: { modules: object[] }[] }} recipes
 * @param {{ id: string, version: string }[]|null} installed
 * @param {object|null} bundle the opened bundle, or null (no counts)
 * @returns {string[]}
 */
export function staleLines({ documents = null, others = [] } = {}, installed = null, bundle = null) {
  if (!installed) return [];
  const index = bundle ? indexBundle(bundle) : null;
  const reports = [
    ...(documents ? staleRecipeReport(documents.modules, installed, { entries: documents.entries, index }) : []),
    ...others.flatMap((r) => staleRecipeReport(r.modules, installed)),
  ];
  const seen = new Set();
  const lines = [];
  for (const r of reports) {
    const key = `${r.id}@${r.recipe}`;
    if (!r.line || seen.has(key)) continue;
    seen.add(key);
    lines.push(`${r.id}: ${r.line}`);
  }
  return lines;
}

/** What the window says after reading a bundle: one plain line when the file was not sealed (D1.2: the plain-http choice), else nothing. */
export const readNotice = (opened) => (opened?.unsealed ? 'This bundle file was not sealed. It was read from your computer and never sat on the server: delete the file when you are done.' : '');

/** 18.4b: said once a file is read (the file-read bundle has no ticket); the text source uses it until the page is reloaded. */
export const HELD_LINE = 'The Sourcery Importer can now use this bundle for the text until you reload this page.';

/**
 * One writing action at a time in the window: a press while another action is still running does nothing. The flag is taken
 * before the first await and released in `finally`. (`committing` in the system's creator footer disables a creator's own
 * buttons and needs `app.element`; a tool window has none of those, so a flag is all this needs.)
 */
function exclusive(handler) {
  return async function once(...args) {
    if (this.busy) return undefined;
    this.busy = true;
    try {
      return await handler.apply(this, args);
    } finally {
      this.busy = false;
    }
  };
}
const exclusiveAll = (actions) => Object.fromEntries(Object.entries(actions).map(([name, fn]) => [name, exclusive(fn)]));

export class SprinterOfficialImporterApp extends COGToolApp {
  static DEFAULT_OPTIONS = {
    id: 'sprinter-official-importer',
    classes: ['cog-sheet-window'],
    window: { title: 'Scenes, art and journals from the modules', icon: 'fa-solid fa-map', resizable: true },
    position: { width: 760, height: 640 },
    actions: exclusiveAll({
      readBundle: SprinterOfficialImporterApp.#onReadBundle,
      importBundle: SprinterOfficialImporterApp.#onImportBundle,
      placeTokens: SprinterOfficialImporterApp.#onPlaceTokens,
      discardBundle: SprinterOfficialImporterApp.#onDiscardBundle,
      previewArt: SprinterOfficialImporterApp.#onPreviewArt,
      writeArt: SprinterOfficialImporterApp.#onWriteArt,
      ...journalActions(loadMatches),
    }),
  };

  static PARTS = { body: { template: TEMPLATE, scrollable: [''] } };

  /** GM only: a player's writes would fail by permission, one error row each. The sidebar button is GM-only already; this also refuses `api.openImporter()`. */
  static mayOpen() {
    if (globalThis.game?.user?.isGM === true) return true;
    globalThis.ui?.notifications?.warn('Only the GM can open the importer.');
    return false;
  }

  constructor(options = {}) {
    super(options);
    this.phase = 'start'; // start | ready | done
    this.problems = [];
    this.plan = [];
    this.bundle = null;
    this.ticket = null;
    this.spent = null;
    this.sceneMatches = [];
    this.documentMatches = [];
    this.tokenReport = null;
    this.artPlan = null;
    this.artReport = null;
    this.artFacts = null;
    this.recipeFacts = null; // { documents, others, installed } for the stale lines
    this.sceneModules = [];
    this.choices = { scenes: true, journals: true, keep: false };
    this.lines = [];
    this.notice = '';
    this.busy = false;
  }

  /** The token rows against the world as it is now (recomputed at every render: the scenes change under the window). */
  #tokenPlan() {
    if (!this.bundle) return [];
    return planOfficialTokens({ matches: this.sceneMatches, documentMatches: this.documentMatches, bundle: this.bundle, world: tokenSceneOf });
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    await loadJournalPartial();
    const { counts, rows } = sceneSummary(this.plan);
    this.artFacts ??= await this.#loadArtFacts();
    return {
      ...context,
      problems: this.problems,
      isStart: this.phase === 'start',
      counts, rows,
      canImport: !!this.bundle && !this.spent?.ok,
      choices: this.choices,
      doneLines: this.phase === 'done' ? this.lines : [],
      hasBundle: !!this.bundle,
      canDiscard: !!this.bundle && !this.spent?.ok,
      notice: this.notice,
      heldLine: this.bundle && !this.ticket ? HELD_LINE : '',
      staleLines: staleLines(this.#recipesRead(), this.recipeFacts?.installed ?? null, this.bundle),
      tokenRows: tokenSummary(this.#tokenPlan()),
      tokenReport: this.tokenReport,
      ...artSection({ plan: this.artPlan, ...this.artFacts }),
      artReport: this.artReport,
      ...journalContext(this),
    };
  }

  static async #onReadBundle() {
    this.problems = [];
    holdBundle(null); // nothing is held until this read has fully succeeded (a failed read keeps no earlier bundle either)
    const pasted = this.element.querySelector('.soi-ticket')?.value ?? '';
    try {
      // A chosen file (the plain-http path) is read on this computer; without one, the ticket's file on the server.
      const file = this.element.querySelector('.soi-file')?.files?.[0];
      const tooLarge = file ? fileTooLarge(file.size) : '';
      if (tooLarge) { this.problems = [tooLarge]; return this.render(); }
      const opened = file ? await openOfficialBundleFile(await file.text(), pastedKey(pasted)) : await openOfficialBundle(pasted);
      this.problems = opened.problems;
      if (!opened.bundle) return this.render();
      const [scenes, maps, documents] = await Promise.all([loadSceneMatches(), loadMapEntries(), loadMatches('documents')]);
      const { entries, problems: recipeProblems } = scenes;
      this.problems.push(...recipeProblems, ...documents.problems);
      this.sceneMatches = entries;
      this.sceneModules = scenes.modules;
      this.documentMatches = documents.entries;
      this.notice = readNotice(opened);
      const io = officialScenesIO();
      const paths = new Set();
      const first = planOfficialScenes({ matches: entries, bundle: opened.bundle, maps, world: (id) => io.findScene(id), dir: io.mapsDir() });
      for (const p of first) if (p.src) paths.add(p.src);
      const missingArt = await missingArtPaths(paths);
      this.bundle = opened.bundle;
      this.ticket = opened.ticket;
      holdBundle(file ? opened.bundle : null); // the held bundle is always the one this window shows
      this.plan = planOfficialScenes({ matches: entries, bundle: opened.bundle, maps, world: (id) => io.findScene(id), dir: io.mapsDir(), missingArt });
      this.phase = 'ready';
    } catch (err) {
      console.error(err);
      this.problems.push(`read failed: ${err?.message ?? err}`);
    }
    return this.render();
  }

  /** "Import" (D5): the ticked parts in order, then the bundle spent once (`runBundleImport`). */
  static async #onImportBundle() {
    if (!globalThis.game.user?.isGM || !this.bundle) return;
    const ticked = (selector) => !!this.element.querySelector(selector)?.checked;
    const choices = { scenes: ticked('.soi-scenes'), journals: ticked('.soi-journals'), keep: ticked('.soi-keep') };
    this.choices = choices;
    this.problems = [];
    if (!choices.scenes && !choices.journals) {
      this.problems.push('Tick Scenes, Journals or both.');
      return this.render();
    }
    const io = officialScenesIO();
    // Re-plan against the world as it is now: a scene may have changed since the preview.
    const missing = new Set(this.plan.filter((p) => p.state === 'missing-art').map((p) => p.src));
    try {
      const done = await runBundleImport({
        choices,
        io: {
          writeScenes: async () => {
            const matches = (await loadSceneMatches()).entries;
            const maps = await loadMapEntries();
            const plan = planOfficialScenes({ matches, bundle: this.bundle, maps, world: (id) => io.findScene(id), dir: io.mapsDir(), missingArt: missing });
            return writeOfficialScenes(plan, io);
          },
          writeJournals: () => writeJournalsNow(this, loadMatches),
          spend: async () => (this.ticket ? spendOfficialBundle(this.ticket) : null),
        },
      });
      if (done.plan) this.plan = done.plan;
      if (done.journalError) this.problems.push(done.journalError);
      this.spent = done.spent;
      this.lines = done.lines;
      this.phase = 'done';
    } catch (err) {
      console.error(err);
      this.problems.push(`import failed: ${err?.message ?? err}`);
    }
    return this.render();
  }

  /** "Place the publisher's tokens" for one scene: the mobs of ours the publisher's tokens name, at their positions. */
  static async #onPlaceTokens(_event, target) {
    const row = this.#tokenPlan().find((p) => p.id === target.dataset.id);
    if (!row || row.state !== 'ready') return;
    if (row.others > 0) {
      const proceed = await foundry.applications.api.DialogV2.confirm({
        window: { title: "Place the publisher's tokens" },
        content: `<p>This scene already has ${Number(row.others)} other token(s). Place the publisher's ${Number(row.tokens.length)} as well?</p>`,
      });
      if (!proceed) return;
    }
    this.tokenReport = await placeOfficialTokens(row, officialTokensIO());
    return this.render();
  }

  /**
   * The art part's plan against the world as it is now: the `art` recipe, the installed modules' folders (one `browse` each) and the
   * world. No bundle is read. A folder that cannot be listed is a problem line and its entries come out `missing-art`.
   */
  async #planArt() {
    const { entries, problems: recipeProblems } = await loadMatches('art');
    const { listing, problems } = await listModuleArt(entries);
    this.problems.push(...recipeProblems, ...problems);
    return planOfficialArt({ entries, ...resolveArt(entries, listing), world: await loadArtWorld() });
  }

  /** The recipes read so far, as `staleLines` takes them: the scenes recipe joins once a bundle is read. */
  #recipesRead() {
    const facts = this.recipeFacts;
    return facts ? { documents: facts.documents, others: [...facts.others, { modules: this.sceneModules }] } : {};
  }

  /** The recipes the art section's "no art from the modules yet" line reads (needs no bundle); null fields when one cannot be read. */
  async #loadArtFacts() {
    try {
      const [art, documents] = await Promise.all([loadMatches('art'), loadMatches('documents')]);
      const ids = [...new Set([...art.modules, ...documents.modules].map((m) => m.id))];
      this.recipeFacts = { documents: { modules: documents.modules, entries: documents.entries }, others: [{ modules: art.modules }], installed: ids.length ? await listInstalledModules(ids) : null };
      return { entries: art.entries, documentMatches: documents.entries };
    } catch (err) {
      console.error(err);
      return {};
    }
  }

  /** Preview: counts per kind and state; nothing is written. */
  static async #onPreviewArt() {
    this.artReport = null;
    this.problems = [];
    try {
      this.artPlan = await this.#planArt();
    } catch (err) {
      console.error(err);
      this.problems.push(`art preview failed: ${err?.message ?? err}`);
    }
    return this.render();
  }

  /** Write the preview again against the world as it is now (a document may have changed since), then report. */
  static async #onWriteArt() {
    if (!globalThis.game.user?.isGM) return;
    this.problems = [];
    try {
      const done = await writeOfficialArt(await this.#planArt(), officialArtIO());
      this.artPlan = done.rows;
      this.artReport = { documents: done.documents, copies: done.copies, tokens: done.tokens, failed: done.failed, withdrawn: done.rows.filter((r) => r.state === 'withdrawn').length };
    } catch (err) {
      console.error(err);
      this.problems.push(`art write failed: ${err?.message ?? err}`);
    }
    return this.render();
  }

  /** Spend a kept bundle on purpose: the file becomes the empty marker and the ticket goes. */
  static async #onDiscardBundle() {
    if (!this.bundle) return;
    const proceed = await foundry.applications.api.DialogV2.confirm({
      window: { title: 'Discard the bundle' },
      content: this.ticket ? '<p>The bundle file on the server becomes an empty marker and this browser forgets its ticket. A later run needs a new export. Discard it?</p>' : '<p>This page forgets the bundle you read from a file; the file on your computer stays. Discard it?</p>',
    });
    if (!proceed) return;
    this.spent = this.ticket ? await spendOfficialBundle(this.ticket) : null;
    holdBundle(null);
    this.notice = !this.ticket || this.spent?.ok ? 'The bundle was discarded.' : 'The bundle could not be overwritten; delete the worlds/<world>/sprinter-export folder by hand.';
    Object.assign(this, { bundle: null, ticket: null, plan: [], tokenReport: null, artPlan: null, artReport: null, phase: 'start' });
    return this.render();
  }
}
