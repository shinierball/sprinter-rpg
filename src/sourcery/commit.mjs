/**
 * src/sourcery/commit.mjs
 * From a plan to world compendiums and the world-setting catalog. The documents are built with the system's own
 * builders (CONTRIBUTING rule 4): canon documents are the compiled `buildPayload` documents the bundled provider's catalogs hold
 * (hydrated where the plan found text; the `build:packs` shapers are build-only and stay out of runtime code), tables through `bookTableSpecs` and `buildPayload('rolltable' | 'journal')`
 * with the world pack ids as link targets. Pure up to `commitImport`, which talks to Foundry only through an `io` object.
 */
import { buildPayload } from '../data/builders/item-payload.mjs';
import { bookTableSpecs, defaultDocUuid, withStableResultIds } from './table-builders.mjs';
import { bookHubSpecs } from './hub-specs.mjs';
import { BOOKS, IMPORT_PACKS, TABLE_PACK, JOURNAL_PACK, VEHICLE_PACK, HUB_PACK, CHARACTER_PACK, RULEBOOK_PACK, worldPackId, worldPackName } from './canon.mjs';
import { isLeftOut } from './import-plan.mjs';
import { setSourceStamp } from '../utils/content-source.mjs';
import { sourceryOf, withSourcery } from './redacted.mjs';
import { fieldMapFor } from './field-maps.mjs';
import { isHiddenId } from '../content/visibility.mjs';
import { plainText } from './text.mjs';
import { getPath, setPath } from '../utils/set-path.mjs';
import { deepEqual } from '../utils/migrations/migrate-tree.mjs';
import { SYSTEM_ID } from '../constants.mjs';
import { isDefaultPicture } from './default-picture.mjs';

const CATALOG_VERSION = 1;
const CHUNK = 50;
const COG_THEME = 'cog';
const MAX_ENTRIES = 5000;
const ACTOR_PACKS = new Set(['mobs', 'pets', 'mercenaries']);
const isRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** A document carrying the source stamp of the book that filled it (7.7c): `{ theme: 'cog', set: <book id>, authorship: 'human' }` (7.16), replacing `bundled`. */
function stampedWithBook(doc, book) {
  return setSourceStamp(doc, { theme: COG_THEME, set: book, authorship: 'human' });
}

/** `Compendium.world.sourcery-skills.Item.<id>` for a canon document link; the system pack for packs the importer does not own. */
function worldUuidFor(owned) {
  return (link) => (owned.has(link.pack)
    ? `Compendium.${worldPackId(link.pack)}.${ACTOR_PACKS.has(link.pack) ? 'Actor' : 'Item'}.${link.id}`
    : defaultDocUuid(link));
}

/** The book a plan entity was read from: for a document read from another book's PDF, the book that PDF is. */
function bookOfEntity(plan, e) {
  const b = plan.books?.[e.book];
  return b?.own === false ? (plan.files?.[b.fileIndex]?.best ?? e.book) : e.book;
}

/**
 * Build everything the commit writes.
 * @param {object} plan from `planImport`
 * @param {{ canon: object[], warnings?: Array, sceneOf?: (hubId: string) => { uuid: string }[] }} ctx the `compileCanon` result the plan
 *   was made from; `sceneOf` (optional, 10.94) lists the book-map scenes each hub links, and without it the hubs are as ever
 * @returns {{ packs: { pack, packId, documentName, label, category, kind, docs: object[] }[], warnings: Array, keepable: Set<string>, borrowed: Map<string, string>, tableBooks: Set<string> }}
 *   the entity packs, then the tables pack and the journals pack when any book supplied tables; what `commitImport`
 *   may keep from an earlier import: `keepable`, the documents this run left unresolved because their book was not
 *   provided; `borrowed`, document id -> book for the documents this run read from another book's file;
 *   `tableBooks`, the books whose tables this run writes
 */
export function buildCommitSet(plan, { canon, warnings = [], sceneOf }) {
  const packs = [];
  const owned = new Set();
  // a hidden (book) document is written only when its plan state is not `unresolved`; ours are written as always.
  const leftOut = new Set((plan.entities ?? []).filter(isLeftOut).map(e => e.id));
  const planned = new Set((plan.entities ?? []).map(e => e.id));
  const skipped = (id, hidden) => hidden && (leftOut.has(id) || !planned.has(id));
  // `not-found`: the book was provided and does not have it, so this run's (empty) result replaces the old one.
  const keepable = new Set((plan.entities ?? []).filter(e => e.state === 'unresolved' && e.reason !== 'not-found').map(e => e.id));
  // The documents a provided book matched carry that book as their set; the rest keep `bundled`.
  // A document read from another book's PDF (its recipe book `own: false`) carries the book that PDF is
  // (`plan.files[fileIndex].best`), not the recipe's; a file that is no recognised book leaves the recipe's book.
  const setOf = (e) => bookOfEntity(plan, e);
  const bookOfId = new Map((plan.entities ?? []).filter(e => e.book && e.state !== 'unresolved').map(e => [e.id, setOf(e)]));
  const borrowed = new Map((plan.entities ?? []).filter(e => e.state !== 'unresolved' && e.book && plan.books?.[e.book]?.own === false).map(e => [e.id, e.book]));
  for (const def of IMPORT_PACKS) {
    const entry = (canon ?? []).find(p => p.pack === def.pack);
    if (!entry) continue;
    // The provenance flag travels on the hydrated payload.
    const docs = entry.docs.filter(({ id, hidden }) => !skipped(id, hidden)).map(({ id, doc }) => {
      const out = structuredClone(plan.hydrated.get(id) ?? doc);
      return bookOfId.has(id) ? stampedWithBook(out, bookOfId.get(id)) : out;
    });
    packs.push({ ...def, packId: worldPackId(def.pack), docs });
    owned.add(def.pack);
  }

  // Tables: every recipe of a provided book; links resolve to the world packs this import creates.
  const rollIds = new Map(); // recipe id -> recipe, for the tables that become RollTables
  for (const book of Object.values(plan.books)) {
    for (const t of book.tables?.tables ?? []) if (t.rollColumn && t.formula) rollIds.set(t.id, t);
  }
  const tableUuid = (recipeId) => (rollIds.has(recipeId) ? `Compendium.${worldPackId(TABLE_PACK.pack)}.RollTable.${rollIds.get(recipeId)._id}` : null);
  const names = new Map();
  for (const entry of canon ?? []) for (const { id, hidden, doc } of entry.docs) if (!skipped(id, hidden)) names.set(`${entry.pack}/${id}`, String(plan.hydrated.get(id)?.name ?? doc.name ?? ''));
  const nameFor = (link) => names.get(`${link.pack}/${link.id}`) ?? '';
  const options = { uuidFor: worldUuidFor(owned), nameFor, tableUuid, rollTableUuid: (recipe) => tableUuid(recipe.id) };
  const rollTables = [];
  const journals = [];
  const vehicles = [];
  for (const [bookId, results] of Object.entries(plan.tableResults)) {
    const file = plan.books[bookId].tables;
    const specs = bookTableSpecs(file, results, { ...options, label: `Tables (${plan.books[bookId].label})` });
    for (const spec of specs.rollTables) rollTables.push(stampedWithBook(withStableResultIds(buildPayload('rolltable', spec, { warnings })), bookId));
    for (const spec of specs.vehicles) vehicles.push(stampedWithBook(buildPayload('mount_vehicle', spec, { warnings }), bookId));
    if (file.journalId) journals.push(stampedWithBook(buildPayload('journal', specs.journal, { warnings }), bookId));
  }
  if (rollTables.length) packs.push({ ...TABLE_PACK, packId: worldPackId(TABLE_PACK.pack), docs: rollTables });
  if (journals.length) packs.push({ ...JOURNAL_PACK, packId: worldPackId(JOURNAL_PACK.pack), docs: journals });
  if (vehicles.length) packs.push({ ...VEHICLE_PACK, packId: worldPackId(VEHICLE_PACK.pack), docs: vehicles });
  // The characters come before the hubs: a hub's NPC row links the character written (`writeHubs` gets `characters.characterIds`).
  const characters = plan.characters ? writeCharacters(plan, packs) : null;
  const hubBooks = plan.hubs ? writeHubs(plan, packs, { warnings, tableUuid, sceneOf, characterIds: characters?.characterIds }) : null;
  return { packs, warnings, keepable, borrowed, tableBooks: new Set(Object.keys(plan.tableResults ?? {})), ...(characters ? { characterBooks: characters.characterBooks } : {}), ...(characters?.leftOffRows.size ? { leftOffRows: characters.leftOffRows } : {}), ...(hubBooks ? { hubBooks } : {}), loadouts: buildWordStore(plan, 'kit'), boxKinds: buildWordStore(plan, 'boxKind') };
}

/**
 * The canon characters of the provided pre-gens (10.96; `plan.characters` is present when the window planned them): one crawler
 * Actor per sheet that resolved, stamped as a hub is (the `book` inside the `sourcery` flag is what `keptIds` reads). A character
 * its sheet did not resolve is left out (`isLeftOut`), as a hidden document is. Pushes the characters pack onto `packs` when any
 * was written.
 * Each written character's left-off row `_id`s are collected too (`leftOffRows`), for `commitImport` to keep from the character already in the world.
 * @returns {{ characterBooks: Set<string>, characterIds: Set<string>, leftOffRows: Map<string, Set<string>> }} the books whose characters this run writes, their `_id`s, and the left-off row ids by character
 */
function writeCharacters(plan, packs) {
  const docs = [];
  const leftOffRows = new Map();
  const characterBooks = new Set();
  for (const e of plan.characters) {
    const doc = isLeftOut(e) ? null : plan.characterDocs?.get(e.id);
    if (!doc) continue;
    characterBooks.add(e.book);
    const lost = (e.leftOffRefs ?? []).map(r => r?._id).filter(id => typeof id === 'string' && id);
    if (lost.length) leftOffRows.set(e.id, new Set(lost));
    // The planned flag carries the hydrator's keys (`emptied`, `unverified`, `generated`, `nameKept`) and a block source's `source`/`module`/`mixed` (17.12); with no source it is the PDF's.
    const flag = sourceryOf(doc);
    docs.push(stampedWithBook(withSourcery(structuredClone(doc), { ...flag, resolved: true, source: flag.source ?? 'pdf', book: e.book }), e.book));
  }
  if (docs.length) packs.push({ ...CHARACTER_PACK, packId: worldPackId(CHARACTER_PACK.pack), docs });
  return { characterBooks, characterIds: new Set(docs.map(d => d._id)), leftOffRows };
}

/** A stored document without the `_stats` Foundry writes at every depth (who created it and when): not part of what a row says. */
function withoutStats(value) {
  if (Array.isArray(value)) return value.map(withoutStats);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== '_stats').map(([key, v]) => [key, withoutStats(v)]));
}

/**
 * The rows a character's book left off, kept from the character already in the world (its embedded item of the same `_id`, as the
 * earlier import wrote it), each put back after the row that preceded it there, and its hotlist or external-buff slot restored.
 * A character that does not exist yet, or lacks the row, is written as planned.
 * @param {object[]} docs the characters this run writes
 * @param {object[]} existing the characters of the world's pack
 * @param {Map<string, Set<string>>} leftOffRows left-off row ids by character `_id`
 * @param {(doc: object) => object} [asStored] a planned character in the form the world stores it (`existing` is read in that form)
 * @returns {{ docs: object[], kept: number }}
 */
function keepLeftOffRows(docs, existing, leftOffRows, asStored = (doc) => doc) {
  const before = new Map(existing.map(d => [d._id, d]));
  let kept = 0;
  const out = docs.map(doc => {
    const lost = leftOffRows.get(doc._id);
    const old = before.get(doc._id);
    if (!lost || !old) return doc;
    const oldItems = old.items ?? [];
    const have = new Set((doc.items ?? []).map(i => i._id));
    // A world row equal to the build's own stand-in changes nothing: it is neither written back nor counted as kept.
    const planned = new Map((asStored(doc).items ?? []).map(i => [i._id, withoutStats(i)]));
    const replaced = oldItems.filter(i => lost.has(i._id) && have.has(i._id) && !deepEqual(withoutStats(i), planned.get(i._id)));
    const rows = oldItems.filter(i => lost.has(i._id) && !have.has(i._id));
    if (!rows.length && !replaced.length) return doc;
    const next = structuredClone(doc);
    next.items ??= [];
    // A row the build stood in for with a plain one (the same `_id`) is replaced in place by the world's.
    for (const row of replaced) next.items[next.items.findIndex(i => i._id === row._id)] = structuredClone(row);
    for (const row of rows) {
      let at = 0;
      for (let k = oldItems.indexOf(row) - 1; k >= 0; k -= 1) {
        const found = next.items.findIndex(i => i._id === oldItems[k]._id);
        if (found >= 0) { at = found + 1; break; }
      }
      next.items.splice(at, 0, structuredClone(row));
    }
    const restored = new Set([...rows, ...replaced].map(r => r._id));
    for (const [path, slots] of [['system.hotlist', old.system?.hotlist], ['system.attributes.externalBuffs', old.system?.attributes?.externalBuffs]]) {
      for (const [slot, id] of Object.entries(slots ?? {})) {
        if (restored.has(id) && getPath(next, `${path}.${slot}`) === undefined) setPath(next, `${path}.${slot}`, id);
      }
    }
    kept += rows.length + replaced.length;
    return next;
  });
  return { docs: out, kept };
}

/**
 * The hubs of the provided books (10.80; `plan.hubs` is present when the window planned them): one JournalEntry per
 * hub whose span resolved, built by `buildPayload` from `bookHubSpecs`; every mob a hub links gains the hub's membership tag in
 * the mobs pack written by this run. Pushes the hubs pack onto `packs` when any hub was built.
 * @returns {Set<string>} the books whose hubs this run writes (`keptIds` keeps the hubs of the others)
 */
function writeHubs(plan, packs, { warnings, tableUuid, sceneOf, characterIds = new Set() }) {
  const docsOf = pack => packs.find(p => p.pack === pack)?.docs ?? [];
  const mobDocs = docsOf('mobs');
  const mobIds = new Set(mobDocs.map(d => d._id));
  const itemPacks = new Map(IMPORT_PACKS.filter(def => def.documentName === 'Item').map(def => [def.pack, new Set(docsOf(def.pack).map(d => d._id))]));
  const links = {
    mobUuid: id => (mobIds.has(id) ? `Compendium.${worldPackId('mobs')}.Actor.${id}` : ''),
    itemUuid: item => (itemPacks.get(item.pack)?.has(item.id) ? `Compendium.${worldPackId(item.pack)}.Item.${item.id}` : ''),
    // An NPC row names a mob or a character; a character this run did not write leaves the row listed-only (10.96 B9).
    npcUuid: id => (id.startsWith('dccchr') ? (characterIds.has(id) ? `Compendium.${worldPackId(CHARACTER_PACK.pack)}.Actor.${id}` : '') : links.mobUuid(id)),
    tableUuid,
    ...(sceneOf ? { sceneOf } : {})
  };
  const tagsByMob = new Map();
  const docs = [];
  const books = new Set();
  for (const [bookId, file] of Object.entries(plan.hubFiles ?? {})) {
    if (plan.books?.[bookId]?.own !== true) continue;
    books.add(bookId);
    const built = bookHubSpecs(file, plan.hubResults ?? new Map(), links);
    for (const message of built.problems) warnings.push({ path: `hubs.${bookId}`, message, code: 'hub-recipe' });
    for (const { sourcery, ...spec } of built.specs) {
      docs.push(stampedWithBook(withSourcery(buildPayload(spec.type, spec, { warnings }), { resolved: true, source: 'pdf', book: bookId, ...sourcery }), bookId));
    }
    for (const [id, tags] of built.tagsByMob) tagsByMob.set(id, [...(tagsByMob.get(id) ?? []), ...tags]);
  }
  for (const doc of mobDocs) {
    const tags = tagsByMob.get(doc._id);
    if (tags) doc.system.tags = [...new Set([...(doc.system.tags ?? []), ...tags])];
  }
  if (docs.length) packs.push({ ...HUB_PACK, packId: worldPackId(HUB_PACK.pack), docs });
  return books;
}

const WORD_STORE_VERSION = 1;
/** The most entries a stored word store is read with: a bound on a hand-edited setting, set well above the canon's largest kind (the box kinds, 52). */
const MAX_WORD_STORE_ENTRIES = 256;
const MAX_WORD_STORE_TEXT = 200;
/** The text paths of an entry the book fills (the kind's field map's), the only keys a stored entry may carry. */
const textPathsOf = kind => fieldMapFor(kind).map(m => m.path);

/**
 * The words an import keeps outside a document, by entry id (the mechanics stay in the bundled entry): the sample kits
 * (`kit`, the `sourceryLoadouts` setting) and the loot-box kinds (`boxKind`, the `sourceryBoxKinds` setting). Each entry of
 * the kind the plan did not leave unresolved, with the book it was read from and its non-empty text paths.
 * @param {object} plan from `planImport`
 * @param {string} kind a Sourcery kind with a field map (`KIND_OF_TYPE`)
 * @returns {{ version: number, entries: Record<string, { book: string, text: Record<string, string> }> }}
 */
function buildWordStore(plan, kind) {
  const entries = {};
  for (const e of plan.entities ?? []) {
    if (e.kind !== kind || !e.book || e.state === 'unresolved') continue;
    const doc = plan.hydrated?.get(e.id);
    entries[e.id] = { book: bookOfEntity(plan, e), text: Object.fromEntries(textPathsOf(kind).map(p => [p, getPath(doc, p)])) };
  }
  return readWordStore({ version: WORD_STORE_VERSION, entries }, kind);
}

/**
 * Sanitise a stored word store (a missing or damaged one reads as empty): at most `MAX_WORD_STORE_ENTRIES` entries, an id that is a book
 * document id, a book that is one of `BOOKS`, text only under the kind's field map paths, each value a trimmed string of at
 * most 200 characters with `<` and `>` neutralised. Anything else is dropped.
 */
export function readWordStore(raw, kind) {
  const entries = {};
  const paths = new Set(textPathsOf(kind));
  if (isRecord(raw) && isRecord(raw.entries)) {
    for (const [id, v] of Object.entries(raw.entries).slice(0, MAX_WORD_STORE_ENTRIES)) {
      if (!isHiddenId(id) || !isRecord(v) || !BOOKS.some(b => b.id === v.book) || !isRecord(v.text)) continue;
      const text = {};
      for (const [path, value] of Object.entries(v.text)) {
        if (!paths.has(path) || typeof value !== 'string') continue;
        const clean = plainText(value).trim();
        if (clean && clean.length <= MAX_WORD_STORE_TEXT) text[path] = clean;
      }
      entries[id] = { book: v.book, text };
    }
  }
  return { version: WORD_STORE_VERSION, entries };
}

/**
 * The word store a run saves: this run's entries over the stored ones; a stored entry whose book this run did not provide
 * stays (as `mergeCatalog` keeps documents by book), one whose book it did provide and no longer finds is dropped.
 * @param {object} previous the stored store (`readWordStore`)
 * @param {object} next this run's (`buildWordStore`)
 * @param {string} kind the kind both stores are of
 * @param {{ provided: Set<string> }} run `provided`: the books this run read
 */
function mergeWordStore(previous, next, kind, { provided }) {
  const entries = { ...next.entries };
  for (const [id, e] of Object.entries(previous.entries)) if (!(id in entries) && !provided.has(e.book)) entries[id] = e;
  return readWordStore({ version: WORD_STORE_VERSION, entries }, kind);
}

/** Sanitise a stored catalog (a missing or damaged setting reads as empty). Fields an older catalog kept for manual input are ignored. */
export function readCatalog(raw) {
  const src = isRecord(raw) ? raw : {};
  const entries = {};
  if (isRecord(src.entries)) {
    for (const [id, v] of Object.entries(src.entries).slice(0, MAX_ENTRIES)) {
      if (isRecord(v)) entries[String(id).slice(0, 64)] = { k: String(v.k ?? '').slice(0, 24), s: String(v.s ?? '').slice(0, 16), b: String(v.b ?? '').slice(0, 24) };
    }
  }
  return {
    version: CATALOG_VERSION,
    importedAt: typeof src.importedAt === 'string' ? src.importedAt.slice(0, 40) : '',
    books: (Array.isArray(src.books) ? src.books : []).filter(isRecord).slice(0, 12).map(b => ({
      id: String(b.id ?? '').slice(0, 24), file: String(b.file ?? '').slice(0, 200), fraction: Number.isFinite(b.fraction) ? b.fraction : 0, own: b.own === true
    })),
    packs: (Array.isArray(src.packs) ? src.packs : []).filter(isRecord).slice(0, 20).map(p => ({
      pack: String(p.pack ?? '').slice(0, 24), packId: String(p.packId ?? '').slice(0, 80), category: String(p.category ?? '').slice(0, 40),
      kind: String(p.kind ?? '').slice(0, 40), label: String(p.label ?? '').slice(0, 80), documentName: String(p.documentName ?? '').slice(0, 24),
      count: Number.isInteger(p.count) ? p.count : 0
    })).filter(p => /^world\.[a-z0-9._-]+$/.test(p.packId) && p.category),
    entries
  };
}

/**
 * The catalog the importer stores: what was imported from where, and every entry's state.
 * @param {object} plan
 * @param {{ packs: object[] }} set from `buildCommitSet`
 * @param {{ now?: string }} [options]
 */
export function buildCatalog(plan, set, { now = new Date().toISOString() } = {}) {
  const entries = {};
  // Hubs of a book that was not provided are listed for the summary only (as the waiting tables are), never stored.
  const hubs = (plan.hubs ?? []).filter(e => e.reason !== 'no-book');
  const characters = (plan.characters ?? []).filter(e => e.reason !== 'no-book');
  for (const e of [...plan.entities, ...plan.tables, ...hubs, ...characters]) if (e.state !== 'complete') entries[e.id] = { k: e.kind, s: e.state, b: e.book ?? '' };
  return readCatalog({
    importedAt: now,
    books: Object.values(plan.books).map(b => ({ id: b.id, file: b.file, fraction: b.fraction, own: b.own === true })),
    packs: set.packs.map(p => ({ pack: p.pack, packId: p.packId, category: p.category, kind: p.kind, label: `Sourcery ${p.label}`, documentName: p.documentName, count: p.docs.length })),
    entries
  });
}

/** A book record of an earlier import that reads better than this run's: from its own PDF, or a closer match. */
const readBetter = (before, now) => !!before && !now?.own && (before.own || before.fraction > (now?.fraction ?? 0));

/**
 * The documents of an earlier import that a run keeps (every one of the rulebook pack that this run did not write): canon documents whose book this run did not provide, or only read
 * from another book's file that matches it worse than the file the earlier import read (only text a book filled: ours are
 * rewritten), and tables of books whose tables this run does not write.
 * @returns {Set<string>} kept document `_id`s
 */
function keptIds(def, docs, set, betterBefore) {
  const tables = def.pack === TABLE_PACK.pack || def.pack === JOURNAL_PACK.pack || def.pack === VEHICLE_PACK.pack;
  const hubs = def.pack === HUB_PACK.pack;
  const characters = def.pack === CHARACTER_PACK.pack;
  const keep = new Set();
  // The rulebook pack: whatever this run did not write itself stays (the PDF import writes none of it).
  if (def.pack === RULEBOOK_PACK.pack) {
    const written = new Set(set.packs.find(p => p.pack === def.pack)?.docs.map(d => d._id));
    for (const doc of docs) if (!written.has(doc._id)) keep.add(doc._id);
    return keep;
  }
  for (const doc of docs) {
    const flag = sourceryOf(doc);
    const book = set.borrowed?.get(doc._id);
    const canon = flag.resolved === true && (set.keepable?.has(doc._id) || (!!book && betterBefore(book)));
    // Hubs go by book, as tables do: a run that provides a book rewrites its hubs. A run with no hub plan keeps none.
    // Characters go by book, as hubs do: a run that provides the pre-gens rewrites its characters; one without keeps them.
    if (characters ? !!set.characterBooks && typeof flag.book === 'string' && !set.characterBooks.has(flag.book) : hubs ? !!set.hubBooks && typeof flag.book === 'string' && !set.hubBooks.has(flag.book) : tables ? typeof flag.book === 'string' && !set.tableBooks?.has(flag.book) : canon) keep.add(doc._id);
  }
  return keep;
}

/**
 * Which books a run adds, replaces and keeps, against the stored catalog (books matched by their own PDF).
 * @returns {{ added: string[], replaced: string[], kept: string[] }} book ids
 */
export function bookChanges(previous, catalog) {
  const own = c => new Set((c?.books ?? []).filter(b => b.own).map(b => b.id));
  const before = own(previous);
  const now = own(catalog);
  return { added: [...now].filter(id => !before.has(id)), replaced: [...now].filter(id => before.has(id)), kept: [...before].filter(id => !now.has(id)) };
}

/**
 * The catalog a run stores: this run's books and entries over the stored ones, the kept documents' entries as they were,
 * and every pack that holds documents after the run, with its count.
 * @param {object} previous the stored catalog (`readCatalog`)
 * @param {object} catalog this run's (`buildCatalog`)
 * @param {{ kept: Set<string>, tableBooks?: Set<string>, keptPacks?: object[], counts?: Record<string, number> }} merge the
 *   kept canon documents' ids, the books whose tables this run wrote (default: the books of its table entries), the packs only kept documents fill, and each pack's
 *   size after the run
 */
export function mergeCatalog(previous, catalog, { kept, tableBooks, keptPacks = [], counts = {} }) {
  tableBooks ??= new Set(Object.values(catalog.entries).filter(e => e.k === 'table').map(e => e.b));
  const books = new Map(previous.books.map(b => [b.id, b]));
  for (const b of catalog.books) if (!readBetter(books.get(b.id), b)) books.set(b.id, b);
  // Tables are kept by book (a matrix has a journal page and no RollTable), documents by id.
  const keptEntry = (id, e) => (e.k === 'table' ? !tableBooks.has(e.b) : kept.has(id));
  const entries = {};
  for (const [id, e] of Object.entries(catalog.entries)) if (!keptEntry(id, e)) entries[id] = e;
  for (const [id, e] of Object.entries(previous.entries)) if (keptEntry(id, e)) entries[id] = e;
  const packs = [...catalog.packs, ...keptPacks].map(p => ({ ...p, count: counts[p.packId] ?? p.count }));
  const order = id => BOOKS.findIndex(b => b.id === id);
  return readCatalog({ ...catalog, books: [...books.values()].sort((a, b) => order(a.id) - order(b.id)), packs, entries });
}

/**
 * What a re-import carries forward from the documents it is about to clear. For each rebuilt document with a
 * same-`_id` document in `before`: `img` (and, for an Actor pack, `prototypeToken.texture.src`) when the rebuilt one is a
 * default picture and the old one is not, and every flag scope of the old document except the system's own, a key the
 * build gave winning. Nothing else.
 * @returns {object[]} the documents, copied where something was carried
 */
function carryForward(docs, before, documentName) {
  const old = new Map(before.map(o => [o._id, o]));
  return docs.map(d => {
    const o = old.get(d._id);
    if (!o) return d;
    const out = { ...d };
    if (isDefaultPicture(d.img) && !isDefaultPicture(o.img)) out.img = o.img;
    const oldToken = o.prototypeToken?.texture?.src;
    if (documentName === 'Actor' && isDefaultPicture(d.prototypeToken?.texture?.src) && !isDefaultPicture(oldToken)) {
      out.prototypeToken = { ...d.prototypeToken, texture: { ...d.prototypeToken?.texture, src: oldToken } };
    }
    if (isRecord(o.flags)) {
      for (const [scope, flags] of Object.entries(o.flags)) {
        if (scope === SYSTEM_ID || !isRecord(flags)) continue;
        out.flags = { ...out.flags, [scope]: { ...flags, ...(isRecord(out.flags?.[scope]) ? out.flags[scope] : {}) } };
      }
    }
    return out;
  });
}

/**
 * Write the commit set. A run adds to an earlier import: a book this run provides replaces its own documents and tables,
 * and what came from books it does not provide stays (`keptIds`). A document that took a carried picture has it in
 * `set.packs[].docs` afterwards too.
 * @param {{ packs: object[], keepable?: Set<string>, borrowed?: Map<string, string>, tableBooks?: Set<string>, hubBooks?: Set<string> }} set
 * @param {object} catalog from `buildCatalog`
 * @param {object} io Foundry side: `{ hasPack(id), createPack({ name, label, documentName }) -> pack, getPack(id) -> pack,
 *   clearPack(pack, { keep }) (deletes every document whose id is not in `keep`), createDocuments(pack, documentName, docs),
 *   saveCatalog(catalog), saveLoadouts?(store) and loadLoadouts?() for the imported sample kits, saveBoxKinds?(store) and loadBoxKinds?() for the imported loot-box kinds, readDocuments?(pack) -> plain documents, asStored?(pack, doc) -> a payload as the pack would store it (defaults filled, as `readDocuments` returns one), loadCatalog?() -> the stored catalog,
 *   listSourceryPackIds?() -> ids of every `world.sourcery-*` pack, deletePack?(id) }`; the last two remove packs that
 *   neither this run nor a kept book fills
 * @param {{ onProgress?: (p: { phase: string, done: number, total: number, label: string }) => void, confirm?: (existing: object[], books: { added: string[], replaced: string[], kept: string[] }) => Promise<boolean> }} [options]
 *   `confirm` is asked once when Sourcery packs already exist; declining writes nothing
 * @returns {Promise<{ cancelled: boolean, written: Record<string, number>, kept: Record<string, number>, keptRows?: number, catalog?: object }>}
 *   `catalog`: the merged catalog that was stored; `keptRows`: the embedded rows kept from the world's characters (`set.leftOffRows`)
 */
export async function commitImport(set, catalog, io, { onProgress, confirm } = {}) {
  const wanted = new Set(set.packs.map(p => p.packId));
  const stale = (io.listSourceryPackIds?.() ?? []).filter(id => !wanted.has(id));
  const existing = [...set.packs.filter(p => io.hasPack(p.packId)), ...stale.filter(id => id !== worldPackId(RULEBOOK_PACK.pack)).map(packId => ({ packId, label: packId }))];
  const previous = readCatalog(await io.loadCatalog?.());
  const current = readCatalog(catalog);
  if (existing.length && confirm && !(await confirm(existing, bookChanges(previous, current)))) return { cancelled: true, written: {}, kept: {} };
  const betterBefore = book => readBetter(previous.books.find(b => b.id === book), current.books.find(b => b.id === book));
  const keepOf = async (def, pack) => keptIds(def, io.readDocuments ? await io.readDocuments(pack) : [], set, betterBefore);
  const total = set.packs.reduce((n, p) => n + p.docs.length, 0);
  let done = 0;
  const written = {};
  const kept = {};
  const keptEntries = new Set();
  const counts = {};
  let keptRows = 0;
  for (const def of set.packs) {
    const label = `Sourcery ${def.label}`;
    const had = io.hasPack(def.packId);
    const pack = had ? await io.getPack(def.packId) : await io.createPack({ name: worldPackName(def.pack), label, documentName: def.documentName });
    const keep = had ? await keepOf(def, pack) : new Set();
    // The characters' rows their book left off come back from the characters already in the world, read before they are cleared.
    const world = had && set.leftOffRows?.size && def.pack === CHARACTER_PACK.pack && io.readDocuments ? await io.readDocuments(pack) : null;
    // What the documents about to be cleared hold that the rebuilt ones lack (their pictures, other modules' flags).
    const before = had && io.readDocuments ? await io.readDocuments(pack) : [];
    await io.clearPack(pack, { keep });
    let docs = def.docs.filter(d => !keep.has(d._id));
    if (world) {
      const merged = keepLeftOffRows(docs, world, set.leftOffRows, io.asStored ? (doc) => io.asStored(pack, doc) : undefined);
      docs = merged.docs;
      keptRows += merged.kept;
    }
    if (before.length) {
      docs = carryForward(docs, before, def.documentName);
      // What reads the set after the write (the offer to update the world's copies) sees each picture as it was written.
      const writtenImg = new Map(docs.map(d => [d._id, d.img]));
      def.docs = def.docs.map(d => (writtenImg.has(d._id) && writtenImg.get(d._id) !== d.img ? { ...d, img: writtenImg.get(d._id) } : d));
    }
    for (let i = 0; i < docs.length; i += CHUNK) {
      const chunk = docs.slice(i, i + CHUNK);
      await io.createDocuments(pack, def.documentName, chunk);
      done += chunk.length;
      onProgress?.({ phase: 'write', done, total, label });
    }
    written[def.pack] = docs.length;
    kept[def.pack] = keep.size;
    for (const id of keep) keptEntries.add(id);
    counts[def.packId] = docs.length + keep.size;
  }
  // A pack this run does not write (no tables this time, say) stays when an earlier book still fills it.
  const keptPacks = [];
  for (const id of stale) {
    const pack = await io.getPack(id);
    const def = previous.packs.find(p => p.packId === id) ?? (id === worldPackId(RULEBOOK_PACK.pack) ? { ...RULEBOOK_PACK, packId: id, label: `Sourcery ${RULEBOOK_PACK.label}` } : undefined);
    const keep = pack && def ? await keepOf(def, pack) : new Set();
    if (keep.size) {
      await io.clearPack(pack, { keep });
      kept[def.pack] = keep.size;
      for (const e of keep) keptEntries.add(e);
      counts[id] = keep.size;
      keptPacks.push(def);
    } else if (io.deletePack) await io.deletePack(id);
    else if (pack) await io.clearPack(pack, { keep: new Set() });
  }
  const merged = mergeCatalog(previous, current, { kept: keptEntries, tableBooks: set.tableBooks, keptPacks, counts });
  await io.saveCatalog(merged);
  const provided = new Set(current.books.filter(b => b.own).map(b => b.id));
  if (io.saveLoadouts) {
    await io.saveLoadouts(mergeWordStore(readWordStore(await io.loadLoadouts?.(), 'kit'), readWordStore(set.loadouts, 'kit'), 'kit', { provided }));
  }
  if (io.saveBoxKinds) {
    await io.saveBoxKinds(mergeWordStore(readWordStore(await io.loadBoxKinds?.(), 'boxKind'), readWordStore(set.boxKinds, 'boxKind'), 'boxKind', { provided }));
  }
  onProgress?.({ phase: 'done', done: total, total, label: '' });
  return { cancelled: false, written, kept, keptRows, catalog: merged };
}
