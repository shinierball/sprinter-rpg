/**
 * src/sourcery/characters.mjs
 * The canon characters of the importer (10.96). Pure; no Foundry globals, no files.
 *
 *   importCatalog(plan, canon)   the catalog a character is built against: the documents this run hydrated, then the canon ones
 *   planCharacters({ … })        compile each character spec against it, then fill the sheet's words from its cells
 *
 * A character is a redacted crawler builder spec. It is compiled AFTER the skills and spells are hydrated, against those
 * hydrated documents, so its embedded copies carry the imported text with no second pass (D7). A ref whose document this run
 * leaves out (its book was not provided) is left off the character by the builder (`missingRef: 'drop'`) and listed on the
 * entry; the character keeps its other numbers. Nothing is invented: a sheet that does not resolve leaves the character
 * unresolved and the commit does not write it.
 */
import { compileSpecs } from '../data/builders/item-payload.mjs';
import { speciesDefinition } from '../data/crawler-creation.mjs';
import { catalogMatch } from '../content/compiled-catalog.mjs';
import { CHARACTER_PACK } from './canon.mjs';
import { resolveSheet, sheetBlock } from './sheet-cells.mjs';
import { fetchBlock } from './resolver.mjs';
import { providedKeys } from './field-maps.mjs';
import { hydrateWithReport } from './hydrator.mjs';
import { emptiedPaths } from './redacted.mjs';
import { isLeftOut, usableSources, sourceBlocks, mergeSources, sourceRead } from './import-plan.mjs';
import { BLOCK_SOURCE } from './merge-blocks.mjs';

/** The kind word of a character in the importer (its field map, its plan entries). */
const CHARACTER_KIND = 'character';

/** The builder's catalog kinds, each with the compiled document types it lists. A buff list holds buffs and debuffs. */
const CATALOG_TYPES = Object.freeze({
  skills: ['skill'], spells: ['spell'], buffs: ['buff', 'debuff'], debuffs: ['debuff'], items: ['gear', 'loot'], races: ['race'], classes: ['class']
});

/**
 * The catalog a character is built against: `{ find, list }` in the shape `buildCrawlerPayload` reads (`compiledCatalogResolver`'s).
 * It answers from the documents of this run's plan (hydrated where the book gave text) and from the compiled canon documents
 * the plan did not touch. A hidden (book) document this run leaves out, or never planned, answers nothing, as the commit does not
 * write it.
 * @param {{ hydrated: Map<string, object>, entities: object[] }} plan from `planImport`
 * @param {{ docs: { id: string, type: string, hidden?: boolean, doc: object }[] }[]} canon `compileCanon` result
 * @returns {{ find: (kind: string, ref: string) => object|null, list: (kind: string) => object[], omitted: (kind: string) => object[] }}
 *   `omitted`: the hidden documents it left out, by kind, so the builder can name the rows they would have given
 */
export function importCatalog(plan, canon) {
  const leftOut = new Set((plan.entities ?? []).filter(isLeftOut).map(e => e.id));
  const planned = new Set((plan.entities ?? []).map(e => e.id));
  const byKind = new Map(Object.keys(CATALOG_TYPES).map(kind => [kind, []]));
  const omittedByKind = new Map(Object.keys(CATALOG_TYPES).map(kind => [kind, []]));
  for (const pack of canon ?? []) {
    for (const { id, type, hidden = false, doc } of pack.docs) {
      if (hidden && (leftOut.has(id) || !planned.has(id))) {
        for (const [kind, types] of Object.entries(CATALOG_TYPES)) if (types.includes(type)) omittedByKind.get(kind).push(doc);
        continue;
      }
      const out = plan.hydrated?.get(id) ?? doc;
      for (const [kind, types] of Object.entries(CATALOG_TYPES)) if (types.includes(type)) byKind.get(kind).push(out);
    }
  }
  const list = kind => byKind.get(kind) ?? [];
  const find = (kind, ref) => (typeof ref === 'string' && ref ? list(kind).find(def => catalogMatch(def, ref)) ?? null : null);
  return { find, list, omitted: kind => omittedByKind.get(kind) ?? [] };
}

/** The entry of a character no sheet read: its book (when a sheets file names it) and why. */
const entryOf = (id, book, over) => ({
  id, kind: CHARACTER_KIND, pack: CHARACTER_PACK.pack, book, hidden: true, state: 'unresolved', reason: null,
  filled: 0, fromBook: 0, verified: 0, unverified: 0, itemNames: 0, emptyPaths: [], needsText: false, leftOffRefs: [], ...over
});

/** The anchors entry that names a character with no sheet, with its book: `{ book, entry }`, or null. */
function anchoredEntry(recognition, id) {
  for (const [book, assigned] of Object.entries(recognition.books ?? {})) {
    const entry = assigned?.entries?.find(e => e.id === id);
    if (entry) return { book, entry };
  }
  return null;
}

/** Compile one spec, leaving off the refs the catalog lacks (`missingRef: 'drop'`, listed). */
function compileCharacter(spec, catalog) {
  const out = {};
  const [doc] = compileSpecs([spec], { warnings: [], dataModel: false, buildOptions: () => ({ catalog, species: speciesDefinition, missingRef: 'drop', out }) });
  return { doc, leftOffRefs: (out.leftOffRefs ?? []).map(r => ({ ref: r.ref, _id: r._id })) };
}

/**
 * Hydrate a character from its PDF block with what the block sources lend laid over it, key by key (`mergeBlocks`, D8.1; 17.12):
 * the same merge, flag and counts as `planImport`. With no source, or none that lends text, it is the PDF's hydration alone.
 * @returns {{ spec: object, r: object, counts: object }} `counts` holds the source counts of the entry (empty with no source text)
 */
function hydrateCharacter(doc, block, options, { sources, id, anchors }) {
  const lent = sources.length ? sourceBlocks(sources, id, CHARACTER_KIND, null) : [];
  const merged = lent.length ? mergeSources(block, lent) : null;
  if (!merged || ![...merged.from.values()].includes(BLOCK_SOURCE.OTHER)) {
    const r = hydrateWithReport(doc, block, options);
    return { spec: r.spec, r, counts: {} };
  }
  const r = hydrateWithReport(doc, merged.block, options);
  const read = sourceRead(r, merged.from, { doc, pdfBlock: block, kind: CHARACTER_KIND, anchors, options });
  return { spec: read.spec, r, counts: read.counts };
}

/** The plan of a character an anchors entry names (a block crawler): resolved through the entry as the importer reads a mob. */
function planBlockCrawler({ loaded, recognition, spec, anchored, catalog, sources }) {
  const { book, entry } = anchored;
  const assigned = recognition.books[book];
  const id = spec._id;
  if (assigned?.own !== true) return { entry: entryOf(id, book, { reason: 'no-book' }) };
  // `fetchBlock` slices by the kind's grammar: the entry reads the block as a mob (`as`), a character has no grammar of its own.
  const { resolution, block } = fetchBlock(loaded[assigned.fileIndex].index, entry, entry.as ?? CHARACTER_KIND, { shift: assigned.shift });
  if (resolution.status !== 'resolved' || !block) return { entry: entryOf(id, book, { reason: 'not-found' }) };
  const { doc, leftOffRefs } = compileCharacter(spec, catalog);
  const options = { kind: CHARACTER_KIND, casing: entry.casing, nameEdits: entry.nameEdits, map: entry.map, provided: providedKeys(entry), check: entry.check ?? {}, source: 'pdf', resolved: true };
  const { spec: out, r, counts } = hydrateCharacter(doc, block, options, { sources, id, anchors: entry });
  const emptyPaths = emptiedPaths(out);
  return {
    doc: out,
    entry: entryOf(id, book, {
      state: 'resolved', filled: r.filled.length, fromBook: r.filled.length, verified: r.verified.length, unverified: r.unverified.length,
      itemNames: r.itemNames.length, emptyPaths, needsText: emptyPaths.length > 0, leftOffRefs, ...counts
    })
  };
}

/**
 * Plan the canon characters. Kept beside `planImport`, which it does not change: the window adds the result to the plan.
 * @param {object} input
 * @param {{ file: string, index: object }[]} input.loaded
 * @param {{ books: Record<string, object> }} input.recognition from `recognise`, then `recogniseSheets`
 * @param {Record<string, { templates: object, sheets: object[] }>} input.sheetFiles `readSheetsFile` results by book id
 * @param {object[]} input.specs the `characters` pack's crawler builder specs (typed `crawler`)
 * @param {object} input.plan from `planImport` (`entities`, `hydrated`)
 * @param {object[]} input.canon `compileCanon` result
 * @param {object[]} [input.blockSources] `planImport`'s block sources (17.12): each source's `blockFor(id, 'character')` is laid over
 *   the sheet's or the block's text by `mergeBlocks`, as `planImport` does; a character with no PDF text takes nothing from them.
 *   With none, the plan is as it is without them.
 * @returns {{ characters: object[], characterDocs: Map<string, object> }}
 *   `characters`: one entry per spec `{ id, kind: 'character', pack: 'characters', book, hidden: true, state, reason, filled, fromBook, verified, unverified, itemNames, emptyPaths, needsText, leftOffRefs }`:
 *   `resolved` (its sheet was found), `unresolved` with `reason: 'not-found'` (the book was provided and the sheet did not resolve),
 *   `'no-book'` (the book was not provided) or `'no-anchor'` (no sheet recipe names it); `characterDocs`: the compiled, hydrated
 *   document of each resolved one, by `_id`; an entry whose text a source lent also carries `planImport`'s source counts
 */
export function planCharacters({ loaded, recognition, sheetFiles, specs, plan, canon, blockSources = [] }) {
  const sources = usableSources(blockSources);
  const catalog = importCatalog(plan, canon);
  const characters = [];
  const characterDocs = new Map();
  for (const spec of Array.isArray(specs) ? specs : []) {
    const id = spec?._id;
    const [book, file] = Object.entries(sheetFiles ?? {}).find(([, f]) => f.sheets?.some(s => s.id === id)) ?? [null, null];
    const sheet = file?.sheets.find(s => s.id === id) ?? null;
    const assigned = book ? recognition.books?.[book] : null;
    if (!sheet) {
      // A block crawler (10.96k) has no sheet: its anchors entry reads the mob's heading, as a mob, for its name.
      const anchored = anchoredEntry(recognition, id);
      if (!anchored) { characters.push(entryOf(id, null, { reason: 'no-anchor' })); continue; }
      const planned = planBlockCrawler({ loaded, recognition, spec, anchored, catalog, sources });
      characters.push(planned.entry);
      if (planned.doc) characterDocs.set(id, planned.doc);
      continue;
    }
    if (assigned?.own !== true) { characters.push(entryOf(id, book, { reason: 'no-book' })); continue; }
    const template = file.templates[sheet.template];
    const resolution = template ? resolveSheet(loaded[assigned.fileIndex].index, sheet, template, { shift: assigned.shift }) : { status: 'unresolved', page: null };
    if (resolution.status !== 'resolved') { characters.push(entryOf(id, book, { reason: 'not-found' })); continue; }
    // Only a character that will be written is compiled: the builder leaves off a ref the catalog lacks (`missingRef: 'drop'`) and lists it.
    const { doc, leftOffRefs } = compileCharacter(spec, catalog);
    const block = sheetBlock(loaded[assigned.fileIndex].index, sheet, template, resolution.page);
    const options = { kind: CHARACTER_KIND, check: sheet.check, provided: Object.keys(sheet.fields), source: 'pdf', resolved: true };
    const { spec: out, r, counts } = hydrateCharacter(doc, block, options, { sources, id, anchors: { check: sheet.check } });
    const emptyPaths = emptiedPaths(out);
    characterDocs.set(id, out);
    characters.push(entryOf(id, book, {
      state: 'resolved', filled: r.filled.length, fromBook: r.filled.length, verified: r.verified.length, unverified: r.unverified.length,
      itemNames: r.itemNames.length, emptyPaths, needsText: emptyPaths.length > 0, leftOffRefs, ...counts
    }));
  }
  return { characters, characterDocs };
}
