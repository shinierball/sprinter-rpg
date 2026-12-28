/**
 * src/sourcery/import-plan.mjs
 * The importer's brain: from indexed PDFs, the committed recipes and the compiled canon documents to a plan
 * the commit writes and a read-only summary the window shows. Pure; no Foundry globals, no files. The app does I/O around it.
 *
 *   recognise(loaded, recipes, canon)  which recipe each PDF matches (the "fraction of anchors resolved", never a gate)
 *   planImport({ loaded, recognition, canon, blockSources })  hydrate every canon document and table, classify each
 *                                      (a block source lends text blocks that `mergeBlocks` lays over the PDF's, key by key)
 *   summarizePlan(plan)                per book: provided and share matched; per kind: how many documents get text
 *
 * The importer asks the end user for nothing: it fills what the PDFs parse and
 * leaves the rest empty and flagged. Every correction happens at authoring time, in the compiler and the committed recipes.
 *
 * States per entry:
 *   resolved     the anchor resolved (the prefix hash agrees, or the entry carries none). A tie among same-name headings that
 *                the page hint or content order broke is resolved too (`resolution.tie` stays on the entry); the PDF-gated
 *                tie-check test proves each such choice against the archive text (design 314 a)
 *   differs      resolved, but the book's text does not start like the recipe's edition (the advisory prefix hash)
 *   unresolved   no heading found, no anchor, or the book was not provided, and text was asked of it: it stays empty
 *   complete     nothing was asked of the book (the spec keeps its text public) and nothing found: not counted as a gap
 * An entry never blocks the import (rule 2): unresolved text stays empty and the document carries
 * `flags.sprinter-rpg.sourcery.resolved = false`.
 */
import { fetchBlock, resolveRecipe } from './resolver.mjs';
import { BLOCK_SOURCE, mergeBlocks, mergeTableCells, pathSources } from './merge-blocks.mjs';
import { hydrateWithReport } from './hydrator.mjs';
import { fieldMapFor, fieldClass, FIELD_CLASS, providedKeys } from './field-maps.mjs';
import { isRedacted, generatedPaths, emptiedPaths, sourceryOf, withSourcery } from './redacted.mjs';
import { hydrateBookTables } from './tables.mjs';
import { hydrateBookHubs } from './hubs.mjs';
import { BOOKS } from './canon.mjs';

/** A recipe book is matched to a PDF only when this share of its anchors resolved (booklike, not an edition gate). */
export const MIN_FRACTION = 0.2;
/** A file that matches fewer anchors than this is only taken as a book when nothing matches better. */
const LOW_FRACTION = 0.5;
/**
 * Below this share of a book's entries the summary warns that the file may be another printing. Measured on the five
 * official PDFs (2026-10-29): each matches 100% of its own book's anchors. 90% sits clearly below that, so a printing
 * that keeps nine entries in ten is not warned about and one that loses more is.
 */
export const OTHER_PRINTING_BELOW = 0.9;

/**
 * The mapped text paths of a kind that exist in the document and are still empty (what the hydrator could fill). Mirrors the
 * hydrator's own rule (it fills only existing, empty paths), kept here so the engine files stay untouched.
 */
export function emptyMappedPaths(spec, kind) {
  const out = [];
  // A generated stand-in and a path the redaction cut (it keeps its plain lines) are fillable like an empty one.
  const generated = new Set([...generatedPaths(spec), ...emptiedPaths(spec)]);
  for (const m of fieldMapFor(kind) ?? []) {
    let cur = spec;
    for (const part of m.path.split('.')) cur = cur && typeof cur === 'object' && Object.hasOwn(cur, part) ? cur[part] : undefined;
    // A redacted document's name is a placeholder: empty as far as the hydrator is concerned.
    const placeholder = m.path === 'name' && isRedacted(spec);
    if (cur !== undefined && (placeholder || generated.has(m.path) || cur === null || (typeof cur === 'string' && cur.trim() === ''))) out.push(m.path);
  }
  return out;
}

/**
 * The paths that still need text because text was asked of the book: the placeholder name of a redacted spec, its
 * generated stand-ins and the paths the redaction emptied
 * (`sourcery.emptied`), each while it is still empty. Exact: a path that is empty in the full spec as well (a
 * public race's prerequisites, the rank notes of a skill the books give none) was never emptied and is never pending, and
 * a spec the redaction did not touch has none.
 * @param {object} spec
 * @param {string} kind
 * @returns {string[]}
 */
export function pendingTextPaths(spec, kind) {
  const asked = new Set([...generatedPaths(spec), ...emptiedPaths(spec)]);
  if (isRedacted(spec)) asked.add('name');
  if (!asked.size) return [];
  return emptyMappedPaths(spec, kind).filter(p => asked.has(p));
}

/**
 * Which recipe book each loaded PDF matches.
 * @param {{ file: string, index: object }[]} loaded indexed PDFs (`buildIndex`, `keepItems` when tables are wanted)
 * @param {Record<string, { entries: object[], tables: object|null }>} recipes by book id (`readAnchorsFile().entries`, `readTablesFile()`)
 * @param {{ id: string, kind: string|null }[][]|object[]} canon `compileCanon` result (for the kind of each entry id)
 * @param {{ minFraction?: number }} [options]
 * @returns {{ files: object[], books: Record<string, object>, anchoredIn: Map<string, string>, entries: Map<string, object>, waitingTables: Record<string, number>, waitingTableRecipes: Record<string, { id: string, number: number }[]> }}
 *   `files[i] = { file, pages, scores: { <bookId>: fraction }, best, fraction }`; `books[bookId] = { file, fileIndex, fraction, own, shift, entries, tables }`
 *   for each recipe book that a file matched
 *
 * Each file IS one book (`files[i].best`): among the recipes it matches at least `LOW_FRACTION` of (or, failing that,
 * `minFraction`), the one with the largest share times anchors found. A table recipe is only numbers (any book has a
 * Table 1) and a small book's headings are often reprinted in the core book, so a share alone would let the core PDF
 * claim the Atlas or the Crawlers book; a count alone would let the core recipe claim a small book that reprints its skills. A book matches
 * its own file when one was provided (`own: true`). Otherwise it borrows the best file (`own: false`): its headings that
 * file reprints still resolve, but its tables are not read from it (`tables: null`), and the planner reports the rest
 * as waiting for the book (`no-book`), not as missing from it.
 */
export function recognise(loaded, recipes, canon, { minFraction = MIN_FRACTION } = {}) {
  const kindById = new Map();
  for (const p of canon ?? []) for (const d of p.docs) if (d.kind) kindById.set(d.id, d.kind);
  const anchoredIn = new Map(); // every entry id of every recipe book -> book id (a book that was not provided still explains its entries)
  const entries = new Map(); // the same ids -> their anchors entry (a block source stands in for a book whose PDF was not provided)
  for (const book of BOOKS) {
    for (const e of recipes[book.id]?.entries ?? []) if (!anchoredIn.has(e.id)) { anchoredIn.set(e.id, book.id); entries.set(e.id, e); }
  }
  const files = loaded.map(l => ({ file: l.file, pages: l.index.numPages ?? l.index.pages?.length ?? 0, scores: {}, best: null, fraction: 0 }));
  // Score every recipe against every file.
  const scored = []; // { book, recipe, per: [{ fileIndex, fraction, resolved, shift }] }
  for (const book of BOOKS) {
    const recipe = recipes[book.id];
    if (!recipe?.entries?.length) continue;
    const per = loaded.map((l, i) => {
      const { summary, shift } = resolveRecipe(l.index, recipe.entries, e => kindById.get(e.id));
      files[i].scores[book.id] = summary.fraction;
      return { fileIndex: i, fraction: summary.fraction, resolved: summary.resolved, shift };
    });
    scored.push({ book, recipe, per });
  }
  // Which book each file is (see above). Below the floor a file is no book.
  files.forEach((f, i) => {
    const cands = scored.map(({ book, per }) => ({ id: book.id, ...per[i] }));
    for (const c of cands) f.fraction = Math.max(f.fraction, c.fraction);
    const strong = cands.filter(c => c.fraction >= Math.max(minFraction, LOW_FRACTION));
    let top = null;
    for (const c of strong.length ? strong : cands.filter(c => c.fraction >= minFraction)) {
      if (!top || c.fraction * c.resolved > top.fraction * top.resolved) top = c;
    }
    f.best = top?.id ?? null;
  });
  const books = {};
  for (const { book, recipe, per } of scored) {
    const mine = per.filter(s => files[s.fileIndex].best === book.id);
    const own = mine.length > 0;
    let top = null;
    for (const s of own ? mine : per) {
      // A tie goes to the file with the fewest pages: the dedicated book, not a larger one that quotes it.
      // Equal fractions and equal page counts keep the first file.
      const better = !top || s.fraction > top.fraction || (s.fraction === top.fraction && files[s.fileIndex].pages < files[top.fileIndex].pages);
      if (better) top = s;
    }
    if (top && top.fraction >= minFraction) {
      books[book.id] = {
        id: book.id, label: book.label, file: loaded[top.fileIndex].file, fileIndex: top.fileIndex, fraction: top.fraction,
        own, shift: top.shift, entries: recipe.entries, tables: own ? (recipe.tables ?? null) : null
      };
    }
  }
  // Tables of a recipe book whose own file was not provided (absent, or only borrowed): listed, never written.
  const waitingTables = {};
  const waitingTableRecipes = {};
  for (const book of BOOKS) {
    const list = recipes[book.id]?.tables?.tables ?? [];
    if (!list.length || books[book.id]?.own === true) continue;
    waitingTables[book.id] = list.length;
    waitingTableRecipes[book.id] = list.map(t => ({ id: t.id, number: t.number }));
  }
  return { files, books, anchoredIn, entries, waitingTables, waitingTableRecipes };
}

/** Mapped paths that still hold the spec's own wording after hydration (the entry does not lend their source, or text is generated). */
function keptOursPaths(spec, skipped, kind) {
  const mapped = new Set((fieldMapFor(kind) ?? []).map(m => m.path));
  return skipped.filter(s => mapped.has(s.path) && fieldClass(kind, s.path) !== FIELD_CLASS.NAME && s.reason !== 'emptied').map(s => s.path).filter((p) => {
    let cur = spec;
    for (const part of p.split('.')) cur = cur && typeof cur === 'object' && Object.hasOwn(cur, part) ? cur[part] : undefined;
    return typeof cur === 'string' && cur.trim() !== '';
  });
}

/** A hidden (book) document the import found no entry for: the commit does not write it. */
export const isLeftOut = (entry) => entry?.hidden === true && entry.state === 'unresolved';

/** Classify a resolution (see the module comment). */
function classify(res) {
  if (!res || res.status !== 'resolved') return 'unresolved';
  if (res.prefixMatch === false) return 'differs';
  return 'resolved';
}

/** The block sources a caller registered that can be asked for a block: `{ id, label, books, blockFor(entryId, kind) }`. */
export const usableSources = list => (Array.isArray(list) ? list : []).filter(s => s && typeof s.blockFor === 'function' && Array.isArray(s.books));

/**
 * Lay each source's table cells (`tableFor(recipe)`) over a hydrated table, in order; a source that throws, or has no `tableFor`
 * or does not stand for the book, lends nothing. `source` is set only when a module cell was taken: `'module'` when every cell
 * with text came from a source, else `'mixed'`.
 * @returns {{ hydrated: object, moduleCells: number }}
 */
function lendTableCells(sources, bookId, recipe, hydrated) {
  const taken = new Set();
  let out = hydrated;
  for (const source of sources) {
    if (typeof source.tableFor !== 'function' || !source.books.includes(bookId)) continue;
    let theirs;
    try { theirs = source.tableFor(recipe); } catch { continue; }
    const merged = mergeTableCells(out, theirs);
    out = merged.hydrated;
    for (const [i, j] of merged.moduleCells) taken.add(`${i}.${j}`);
  }
  if (!taken.size) return { hydrated, moduleCells: 0 };
  const withText = out.rows.reduce((n, r) => n + r.cells.filter(c => typeof c === 'string' && c.trim() !== '').length, 0);
  return { hydrated: { ...out, source: taken.size >= withText ? BLOCK_SOURCE.OTHER : BLOCK_SOURCE.MIXED }, moduleCells: taken.size };
}

/**
 * The blocks the sources lend for one entry, in order. With `book` (no PDF text for the entry) only a source whose `books` name it lends;
 * a source that throws or returns no object lends nothing.
 */
export function sourceBlocks(sources, id, kind, book) {
  const out = [];
  for (const source of sources) {
    if (book !== null && !source.books.includes(book)) continue;
    try {
      const block = source.blockFor(id, kind);
      if (block && typeof block === 'object') out.push(block);
    } catch { /* a source that throws lends nothing */ }
  }
  return out;
}

/** Lay each source's block over the PDF's (or over nothing) in order; a key keeps the latest source that gave it text. */
export function mergeSources(pdfBlock, blocks) {
  let block = pdfBlock;
  const from = new Map();
  for (const other of blocks) {
    const merged = mergeBlocks(block, other);
    for (const [key, source] of merged.from) if (source === BLOCK_SOURCE.OTHER || !from.has(key)) from.set(key, source);
    block = merged.block;
  }
  return { block, from };
}

/** A block of a source standing in for the book: only the embedded items the entry's `items` selector lists. */
function limitItems(block, anchors) {
  if (!block.items) return block;
  const listed = new Set((anchors?.items ?? []).map(i => i.id));
  return { ...block, items: Object.fromEntries(Object.entries(block.items).filter(([id]) => listed.has(id))) };
}

/** Which filled paths took a source's text, and how many of them the recipe's reviewed hash verifies (the report's counts). */
function readModuleSources(r, from, kind, anchors) {
  const names = r.itemNames.map(id => `items.${id}.name`);
  const read = pathSources(kind, from, [...r.filled, ...names], anchors);
  const filledModule = read.module.filter(p => r.filled.includes(p));
  return {
    module: read.module, mixed: read.mixed, moduleFilled: filledModule.length,
    verified: filledModule.filter(p => r.verified.includes(p)), unverified: filledModule.filter(p => r.unverified.includes(p))
  };
}

/**
 * The flag and the report counts of a hydration that took a block source's text (D8.4, D8.5), shared by `planImport` and the
 * characters (`planCharacters`, 17.12). The PDF's own reading is hashed again only for the paths the source's text left unverified.
 * @param {{ spec: object, filled: string[], verified: string[], unverified: string[], itemNames: string[] }} r the hydration of the merged block
 * @param {Map<string, string>} from `mergeSources`' map
 * @param {{ doc: object, pdfBlock: object|null, kind: string, anchors: object|null, options: object }} input `pdfBlock` only when the PDF
 *   resolved; `options` the hydrator options of the PDF's reading
 * @returns {{ spec: object, counts: object }} the spec with `sourcery.source` (and `module` / `mixed` lists); the entry's counts
 */
export function sourceRead(r, from, { doc, pdfBlock, kind, anchors, options }) {
  const read = readModuleSources(r, from, kind, anchors);
  const would = pdfBlock && read.unverified.length ? hydrateWithReport(doc, pdfBlock, options) : null;
  const wouldPaths = read.unverified.filter(p => would && Object.hasOwn(would.checks, p) && would.checks[p] === (anchors?.check ?? {})[p]);
  const pdfPaths = r.filled.filter(p => !read.module.includes(p) && !read.mixed.includes(p));
  const source = !pdfBlock || (read.module.length && !pdfPaths.length && !read.mixed.length) ? 'module' : (read.module.length || read.mixed.length) ? 'mixed' : 'pdf';
  const spec = { ...r.spec, flags: withSourcery(r.spec, { ...sourceryOf(r.spec), source, ...(read.module.length ? { module: read.module } : {}), ...(read.mixed.length ? { mixed: read.mixed } : {}) }).flags };
  return {
    spec,
    counts: {
      source, moduleFilled: read.moduleFilled, mixedFilled: read.mixed.length, moduleVerified: read.verified.length, moduleUnverified: read.unverified.length,
      pdfWouldVerify: wouldPaths.length, pdfWouldVerifyPaths: wouldPaths
    }
  };
}

/**
 * Plan the import.
 * @param {object} input
 * @param {{ file: string, index: object }[]} input.loaded
 * @param {{ files: object[], books: Record<string, object>, anchoredIn?: Map<string, string>, entries?: Map<string, object> }} input.recognition from `recognise`
 * @param {object[]} input.canon `compileCanon` result
 * @param {{ id: string, label?: string, books: string[], blockFor: (entryId: string, kind: string) => (object|null) }[]} [input.blockSources]
 *   other places that hold a book's text: each source's block for an entry is laid over the PDF's by `mergeBlocks`, one source key at a
 *   time; `books` names the books it stands for when no PDF was provided. With none registered the plan is as it is without them.
 * @returns {object} `{ files, books, entities, tables, waitingTables, waitingTableList, hydrated, tableResults, kinds, totals }`;
 *   `tables` is what the commit writes; `waitingTableList` holds the tables of books not provided and is for the summary only
 */
export function planImport({ loaded, recognition, canon, blockSources = [] }) {
  const sources = usableSources(blockSources);
  const bookOf = new Map(); // entry id -> { book, entry }
  // An entry of a book whose own file was provided comes before one of a book that only borrows a file (a kit both books print
  // is read from the Crawlers PDF through its own entry, not through core's recipe matched against it), then book order.
  for (const own of [true, false]) {
    for (const book of BOOKS) {
      const assigned = recognition.books[book.id];
      if (!assigned || (assigned.own === true) !== own) continue;
      for (const e of assigned.entries ?? []) if (!bookOf.has(e.id)) bookOf.set(e.id, { book: book.id, entry: e });
    }
  }
  const entities = [];
  const hydrated = new Map();
  for (const pack of canon) {
    for (const { id, kind, type, hidden = false, doc } of pack.docs) {
      if (!kind) continue;
      const info = bookOf.get(id) ?? null;
      const entry = { id, kind, type, hidden, pack: pack.pack, book: info?.book ?? null, reason: null, state: 'complete', resolution: null, chosen: null, filled: 0, fromBook: 0, emptiedNow: 0, keptOurs: 0, verified: 0, unverified: 0, itemNames: 0, itemsKept: 0, needsText: false, emptyPaths: [] };
      let out = doc;

      let pdfBlock = null;
      let resolution = null;
      if (info) {
        const book = recognition.books[info.book];
        const index = loaded[book.fileIndex].index;
        ({ resolution, block: pdfBlock } = fetchBlock(index, info.entry, kind, { shift: book.shift }));
        entry.resolution = resolution;
      }
      const pdfResolved = resolution?.status === 'resolved' && !!pdfBlock;
      // What the block sources lend for this entry, laid over the PDF's block key by key. With no PDF text for the entry, a source
      // stands in for the book only where its `books` name the entry's book, and the entry's anchors come from the recipe book.
      const anchors = info?.entry ?? recognition.entries?.get(id) ?? null;
      const lent = sources.length && (pdfResolved || anchors) ? sourceBlocks(sources, id, kind, pdfResolved ? null : (info?.book ?? recognition.anchoredIn?.get(id))) : [];
      const merged = lent.length ? mergeSources(pdfResolved ? pdfBlock : null, pdfResolved ? lent : lent.map(b => limitItems(b, anchors))) : null;
      const moduleUsed = !!merged && [...merged.from.values()].includes(BLOCK_SOURCE.OTHER);

      if (pdfResolved || moduleUsed) {
        const block = moduleUsed ? merged.block : pdfBlock;
        // Nothing was asked of the book (a public spec) and nothing is filled: the entry is complete, not counted.
        const pending = pendingTextPaths(doc, kind);
        const moduleName = moduleUsed && merged.from.get('name') === BLOCK_SOURCE.OTHER;
        // The module's name is used as it is: our casing mask and name edits correct a PDF heading and would garble it (D8.2a.1 B).
        const options = (casing = true) => ({ kind, casing: casing ? anchors.casing : undefined, nameEdits: casing ? anchors.nameEdits : undefined, map: anchors.map, provided: providedKeys(anchors), source: 'pdf', resolved: true, check: anchors.check ?? {} });
        const r = hydrateWithReport(doc, block, options(!moduleName));
        let spec = r.spec;
        if (moduleUsed) {
          const read = sourceRead(r, merged.from, { doc, pdfBlock: pdfResolved ? pdfBlock : null, kind, anchors, options: options() });
          spec = read.spec;
          Object.assign(entry, read.counts);
        }
        if (pending.length || r.filled.length || r.emptiedNow.length || r.itemNames.length || r.itemsKept.length) {
          out = spec; entry.filled = r.filled.length;
          entry.state = pdfResolved ? classify(resolution) : 'resolved';
        }
        // what the book filled, what it left empty (flagged), what still holds our wording.
        entry.fromBook = r.filled.length;
        entry.emptiedNow = r.emptiedNow.length;
        entry.keptOursPaths = keptOursPaths(r.spec, r.skipped, kind);
        entry.keptOurs = entry.keptOursPaths.length;
        // each filled field against the recipe's hash of its reviewed text; an unhashed field imports, flagged.
        entry.filledPaths = r.filled;
        entry.verified = r.verified.length;
        entry.unverified = r.unverified.length;
        entry.unverifiedPaths = r.unverified;
        entry.checks = r.checks;
        entry.itemNames = r.itemNames.length;
        entry.itemsKept = r.itemsKept.length;
        if (pdfResolved) entry.chosen = { page: resolution.hit.page, j: resolution.hit.j };
        else { entry.resolution = { status: 'resolved', source: 'module' }; entry.book ??= info?.book ?? recognition.anchoredIn?.get(id) ?? null; }
      } else if (info) {
        // Not in a borrowed file: the book itself was not provided (see `recognise`).
        entry.state = 'unresolved'; entry.reason = recognition.books[info.book].own === false ? 'no-book' : 'not-found';
      } else {
        entry.state = 'unresolved';
        entry.reason = recognition.anchoredIn?.has(id) ? 'no-book' : 'no-anchor';
        // The book that prints it, named whichever files this run read: a file of another book that reprints part of that book's
        // headings (the core book's loot lists, which Atlas repeats) must not decide whether the catalog names the book.
        if (entry.reason === 'no-book') entry.book ??= recognition.anchoredIn.get(id);
      }
      if (entry.state === 'unresolved') {
        // Nothing found: empty text stays empty and carries the flag; a spec that was asked for nothing is left alone.
        // A hidden (book) document that was not found stays unresolved even then: the commit leaves it out.
        if (pendingTextPaths(doc, kind).length) out = hydrateWithReport(doc, null, { kind, source: 'none', resolved: false }).spec;
        else if (!hidden) entry.state = 'complete';
      }
      entry.emptyPaths = pendingTextPaths(out, kind);
      entry.needsText = entry.emptyPaths.length > 0;
      if (out !== doc) hydrated.set(id, out);
      entities.push(entry);
    }
  }

  // Tables of the books that were provided.
  const tables = [];
  const tableResults = {};
  for (const book of Object.values(recognition.books)) {
    if (!book.tables?.tables?.length) continue;
    const index = loaded[book.fileIndex].index;
    const results = hydrateBookTables(index, book.tables.tables, book.entries);
    tableResults[book.id] = results;
    for (const recipe of book.tables.tables) {
      const { resolution } = results.get(recipe.id);
      // A source that stands for the book may lend table cells; with none that does, the table is the PDF's, as it was.
      const lent = lendTableCells(sources, book.id, recipe, results.get(recipe.id).hydrated);
      const h = lent.hydrated;
      if (lent.moduleCells) results.set(recipe.id, { hydrated: h, resolution });
      const unresolvedWarning = h.warnings.some(w => w.startsWith('unresolved'));
      const shapeWarnings = h.warnings.filter(w => !w.startsWith('unresolved'));
      let state;
      if (unresolvedWarning) state = 'unresolved';
      else if (shapeWarnings.length) state = 'differs';
      else state = 'resolved';
      const entry = {
        id: recipe.id, kind: 'table', pack: 'tables', book: book.id, number: recipe.number, state,
        resolution, warnings: [...h.warnings], chosen: null,
        filled: h.rows.filter(r => r.cells.some(Boolean)).length,
        needsText: unresolvedWarning || shapeWarnings.some(w => w.startsWith('rows short')), emptyPaths: [],
        reason: unresolvedWarning ? 'not-found' : null
      };
      if (resolution?.hit) entry.chosen = { page: resolution.hit.page, j: resolution.hit.j };
      if (lent.moduleCells) Object.assign(entry, { source: h.source, moduleCells: lent.moduleCells });
      tables.push(entry);
    }
  }

  // Tables of books that were not provided: asked and empty, waiting for a book. Kept apart from `tables` (the commit set
  // writes `plan.tables`); only the summary reads this list.
  const waitingTableList = [];
  for (const [bookId, list] of Object.entries(recognition.waitingTableRecipes ?? {})) {
    for (const t of list) waitingTableList.push({ id: t.id, kind: 'table', pack: 'tables', book: bookId, number: t.number, state: 'unresolved', reason: 'no-book', needsText: true, filled: 0, emptyPaths: [] });
  }

  // Count per kind and state.
  const kinds = {};
  const bump = (e) => {
    const k = kinds[e.kind] ??= { kind: e.kind, total: 0, resolved: 0, differs: 0, unresolved: 0, complete: 0 };
    k.total++;
    k[e.state]++;
  };
  entities.forEach(bump);
  tables.forEach(bump);
  waitingTableList.forEach(bump);
  const sum = key => entities.reduce((n, e) => n + (e[key] ?? 0), 0);
  const totals = { entities: entities.length, tables: tables.length, hydrated: hydrated.size, filled: sum('filled'), fromBook: sum('fromBook'), emptiedNow: sum('emptiedNow'), keptOurs: sum('keptOurs'), verified: sum('verified'), unverified: sum('unverified') };
  return {
    files: recognition.files, books: recognition.books, entities, tables, waitingTables: recognition.waitingTables ?? {}, waitingTableList, hydrated, tableResults, kinds, totals,
    ...(sources.length ? { sources: sources.map(({ id, label, books }) => ({ id, label: label ?? id, books: [...books] })) } : {})
  };
}

/**
 * Plan the hubs of the books that print them (10.80 6.4). Kept beside `planImport`, which it does not change: the window adds
 * the result to the plan.
 * @param {object} input
 * @param {{ books: Record<string, object> }} input.recognition from `recognise`
 * @param {Record<string, { hubs: object[] }>} input.hubFiles `readHubsFile` results by book id
 * @returns {{ hubs: object[], hubResults: Map<string, object> }}
 *   `hubs`: one entry `{ id, kind: 'hub', pack: 'hubs', book, hubKind, state, reason, filled, emptyPaths, needsText, verified, unverified }`
 *   per recipe hub: `resolved` (its span was found), `unresolved` with `reason: 'not-found'`, or for a book that was not provided
 *   `unresolved` with `reason: 'no-book'` (listed for the summary only, as the waiting tables are); `hubResults`: `hydrateBookHubs`'
 *   results of the provided books, by hub id
 */
export function planHubs({ loaded, recognition, hubFiles }) {
  const hubs = [];
  const hubResults = new Map();
  for (const [bookId, file] of Object.entries(hubFiles ?? {})) {
    const book = recognition.books?.[bookId];
    const results = book?.own === true ? hydrateBookHubs(loaded[book.fileIndex].index, file, { shift: book.shift }) : null;
    for (const hub of file.hubs ?? []) {
      const result = results?.get(hub.id);
      if (result) hubResults.set(hub.id, result);
      const resolved = result?.resolution?.status === 'resolved';
      hubs.push({
        id: hub.id, kind: 'hub', pack: 'hubs', book: bookId, hubKind: hub.kind,
        state: resolved ? 'resolved' : 'unresolved', reason: resolved ? null : (results ? 'not-found' : 'no-book'),
        filled: result?.filled.length ?? 0, emptyPaths: resolved ? [...result.emptied] : [], needsText: !resolved || result.emptied.length > 0,
        verified: result?.verified.length ?? 0, unverified: result?.unverified.length ?? 0
      });
    }
  }
  return { hubs, hubResults };
}

/**
 * The read-only summary the window shows before it writes (design 312 a): no inputs, a go or no-go.
 *  - per book: whether a file for it was provided, the share of its entries that matched, and a note when that share is
 *    low (316 a: the file may be another printing; what resolves is used, the rest stays empty and flagged)
 *  - per kind: of the documents text was asked of, how many get text, how many stay empty and flagged
 *    `resolved: false` (313 a), and how many got text but still lack some of it (`partial`)
 * "Complete" entries (a public spec with its own text, nothing found) were asked for nothing, so they are not gaps and
 * are left out of the counts.
 * @param {object} plan from `planImport`
 * Empty entries are split by reason: `waiting` (its book was not provided) and `notFound` (not in the provided book) and `noRecipe` (the system has no recipe entry for it).
 * `unrecognised` lists files that matched no book, with their best match percent.
 * `fieldsByKind` and `fields` also count the paths a block source gave (`fromModule`, `mixed`, how many of them the recipe's reviewed
 * text verifies, and how many it does not that the PDF's own reading would have: `pdfWouldVerify`). A book a source stands for,
 * with no PDF, is `provided` with `file: ''` and `by` the source's label.
 * `tableCells` counts the table cells a source lent (`fromModule`), the tables that took any (`tables`) and those that read both sources (`mixed`).
 * @returns {{ books: object[], kinds: object[], totals: object, unrecognised: { file: string, pct: number }[] }}
 */
export function summarizePlan(plan) {
  const books = BOOKS.filter((book) => !(book.sheets || book.characters) || plan.characters).map(({ id, label }) => {
    const b = plan.books[id];
    const pdfProvided = !!b && b.own !== false;
    // A block source that stands for the book supplies it when no PDF did.
    const by = pdfProvided ? '' : (plan.sources ?? []).find(src => src.books.includes(id))?.label ?? '';
    const provided = pdfProvided || by !== '';
    const pct = pdfProvided ? Math.round(b.fraction * 100) : 0;
    const low = pdfProvided && b.fraction < OTHER_PRINTING_BELOW;
    const differs = plan.entities.filter(e => e.book === id && e.state === 'differs').length;
    const differsNote = differs ? `${differs} ${differs === 1 ? 'entry starts' : 'entries start'} differently from the edition the recipes expect. It may be another printing.` : '';
    const tablesWaiting = plan.waitingTables?.[id] ?? 0;
    // A source lends text, not tables: tables are read from the book's PDF only, so a source-only book's tables still wait.
    const tablesNote = tablesWaiting ? (by ? `${tablesWaiting} ${tablesWaiting === 1 ? 'table waits' : 'tables wait'} for this book's PDF.` : `${tablesWaiting} ${tablesWaiting === 1 ? 'table waits' : 'tables wait'} for this book.`) : '';
    const line = pdfProvided ? `found in ${b.file}, matched ${pct}% of its entries.` : by ? `provided by ${by}.` : '';
    return { id, label, provided, file: pdfProvided ? b.file : '', ...(by ? { by } : {}), line, pct, low, tablesWaiting, tablesNote, note: low ? `Matched ${pct}% of this book. It may be another printing.` : '', differs, differsNote };
  });
  const all = [...plan.entities, ...plan.tables, ...(plan.waitingTableList ?? []), ...(plan.hubs ?? []), ...(plan.characters ?? [])];
  const order = [...new Set(all.map(e => e.kind))];
  const kinds = order.map((kind) => {
    // A hidden document the import found nothing for is left out, not written empty: counted apart, not as asked.
    const leftOut = all.filter(e => e.kind === kind && isLeftOut(e)).length;
    const asked = all.filter(e => e.kind === kind && e.state !== 'complete' && !isLeftOut(e));
    const unresolved = asked.filter(e => e.state === 'unresolved');
    const empty = unresolved.length;
    // The GM can act on the first (add the PDF); the second is a maintainer gap (not-found, no-anchor).
    const waiting = unresolved.filter(e => e.reason === 'no-book').length;
    const noRecipe = unresolved.filter(e => e.reason === 'no-anchor').length;
    return { kind, asked: asked.length, leftOut, withText: asked.length - empty, empty, waiting, notFound: empty - waiting - noRecipe, noRecipe, partial: asked.filter(e => e.state !== 'unresolved' && e.needsText).length };
  }).filter(k => k.asked > 0 || k.leftOut > 0);
  const totals = { asked: 0, leftOut: 0, withText: 0, empty: 0, waiting: 0, notFound: 0, noRecipe: 0 };
  for (const k of kinds) for (const key of Object.keys(totals)) totals[key] += k[key];
  // A PDF below the match floor is no rulebook; the window names it so it is not silently ignored.
  const unrecognised = (plan.files ?? []).filter(f => f.best === null).map(f => ({ file: f.file, pct: Math.round((f.fraction ?? 0) * 100) }));
  // A further file that matched a book already taken from an earlier file is not used; the window says so.
  const alsoMatched = (plan.files ?? []).map((f, i) => ({ f, i })).filter(({ f, i }) => f.best != null && plan.books[f.best]?.fileIndex !== i)
    .map(({ f }) => ({ file: f.file, book: f.best, label: BOOKS.find(b => b.id === f.best)?.label ?? f.best }));
  // per kind, mapped fields filled from the book (`verified` when the text hashes to the recipe's hash for it, `unverified` otherwise: still
  // imported, flagged), emptied and flagged (the book was provided, its text did not parse), still our wording.
  // The pre-gens and block crawlers (`plan.characters`) carry the same counts as an entity.
  const counted = [...plan.entities, ...(plan.characters ?? [])];
  const fieldsByKind = [...new Set(counted.map(e => e.kind))].map((kind) => {
    const list = counted.filter(e => e.kind === kind);
    const sum = key => list.reduce((n, e) => n + (e[key] ?? 0), 0);
    return {
      kind, fromBook: sum('fromBook'), emptiedNow: sum('emptiedNow'), keptOurs: sum('keptOurs'), verified: sum('verified'), unverified: sum('unverified'), itemNames: sum('itemNames'), itemsKept: sum('itemsKept'),
      fromModule: sum('moduleFilled'), mixed: sum('mixedFilled'), moduleVerified: sum('moduleVerified'), moduleUnverified: sum('moduleUnverified'), pdfWouldVerify: sum('pdfWouldVerify')
    };
  });
  const fields = { fromBook: 0, emptiedNow: 0, keptOurs: 0, verified: 0, unverified: 0, itemNames: 0, itemsKept: 0, fromModule: 0, mixed: 0, moduleVerified: 0, moduleUnverified: 0, pdfWouldVerify: 0 };
  for (const k of fieldsByKind) for (const key of Object.keys(fields)) fields[key] += k[key];
  // Table cells a source lent: its own count, beside the fields, with how many tables took any.
  const lentTables = plan.tables.filter(t => t.moduleCells);
  const tableCells = { fromModule: lentTables.reduce((n, t) => n + t.moduleCells, 0), tables: lentTables.length, mixed: lentTables.filter(t => t.source === BLOCK_SOURCE.MIXED).length };
  return { books, kinds, totals, fields, fieldsByKind, tableCells, unrecognised, alsoMatched };
}
