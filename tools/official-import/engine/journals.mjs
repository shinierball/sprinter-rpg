/**
 * tools/official-import/engine/journals.mjs
 * PLAN 17.10 (design D11, Questions 6341 a and 6345 a). The seven official journal entries, whole, into the world
 * compendium `world.sourcery-rulebook`: `_id`s of entries and pages kept, every `@UUID[...]` rewritten, pictures kept by reference to
 * the installed module (D6.1), the HTML cleaned before it is stored. Pure against injected `clean`, `exists` and `io`; the Foundry
 * side is foundry/journals-io.mjs.
 *
 * What happens to a page's HTML, in this order (`journalData`):
 *   1. `rewriteLinks`: each `@UUID[...]{label}` becomes a link to the copy in the rulebook pack, a link to our document, or its label.
 *   2. `prepareHtml`: a DOM pass of our own removes what a journal never needs (script, style, iframe, object, embed, link, meta,
 *      base, forms and their fields, video, audio, picture and their sources), every `on*` attribute, `srcdoc`, `srcset`, a `href`
 *      that is not http, https, mailto or an anchor, a `style` declaration that fetches or runs anything; keeps an `<img>` only when
 *      its `src` is a file of the entry's own official module (anything else is dropped and counted).
 *   3. `clean` (Foundry's own `foundry.utils.cleanHTML`, client/utils/helpers.mjs): parses the result and rebuilds it keeping only
 *      the tags and attributes Foundry allows (ALLOWED_HTML_TAGS / ALLOWED_HTML_ATTRIBUTES); every other element goes with its
 *      children, a `href`/`src`/`cite` with a scheme outside http, https, data, mailto, obsidian and syrinscape-online goes, an
 *      iframe is sandboxed. Step 2 is not a second cleaner: it decides what is ours to keep (pictures, foreign embeds); step 3 is the
 *      one that makes the markup safe to store.
 */
import { buildPayload } from '#system/src/data/builders/item-payload.mjs';
import { sha256 } from '#system/src/sourcery/hash.mjs';
import { TABLE_PACK, RULEBOOK_PACK, worldPackId } from '#system/src/sourcery/canon.mjs';
import { JOURNAL_FLAG, importerFlag, withImporterFlags } from './flags.mjs';
import { ART_KINDS } from './art-kinds.mjs';
import { officialModulePath } from './art.mjs';

/** The world compendium the entries go into (D11): `world.sourcery-rulebook`, a journal pack of the Sourcery catalog (`RULEBOOK_PACK`, public). */
export const RULEBOOK_PACK_ID = worldPackId(RULEBOOK_PACK.pack);

/** The words of a row's state, as the window shows them. */
export const JOURNAL_STATES = Object.freeze({
  ready: 'to write',
  replace: 'to replace',
  current: 'already written',
  kept: 'kept (edited by hand)',
  'not-in-bundle': 'not in the bundle',
  failed: 'failed',
  written: 'written',
});

const ID = /^[A-Za-z0-9]{16}$/;
const PAGE_TYPES = Object.freeze(['text', 'image']);
const UUID_LINK = /@UUID\[([^\]]*)\](?:\{([^}]*)\})?/g;
/** Elements a journal never needs; removed with their children before Foundry's cleaner runs (see the file header, step 2). */
const DROP_ELEMENTS = 'script,style,iframe,object,embed,link,meta,base,frame,frameset,applet,video,audio,source,track,picture,form,input,button,select,textarea,datalist,fieldset,svg,math';
const DROP_ATTRIBUTES = Object.freeze(['srcdoc', 'srcset', 'sizes', 'formaction', 'ping', 'background', 'poster', 'xlink:href']);
const SAFE_HREF = /^(https?:|mailto:|#)/i;
// A declaration is dropped when it holds a backslash (a CSS escape can spell `url`) or a function that takes a URL.
const BAD_STYLE = /\\|(?:url|image-set|image|cross-fade|element|src)\s*\(|expression|@import|javascript:|behaviou?r|binding/i;

/** Our canon document kinds that a link may name: the pack of ours each lives in and the document name. */
export function ourDocumentOf(kind) {
  if (kind === 'table') return { pack: TABLE_PACK.pack, documentName: TABLE_PACK.documentName };
  const def = ART_KINDS[kind];
  return def ? { pack: def.pack, documentName: def.actor ? 'Actor' : 'Item' } : null;
}

/**
 * The official documents a link may point at, each with the uuid of ours it becomes. Keys: `<module>.<pack>.<id>` for a compendium
 * document, `Scene:<module>:<id>` for a scene. A copy listed in `unmatched.json` with `why: copy` follows its matched twin (the
 * same kind and name hash).
 * @returns {Map<string, string>}
 */
export function buildLinkTargets({ documentMatches = [], unmatched = [], sceneMatches = [] }) {
  const targets = new Map();
  const uuidOf = (entry) => {
    const ours = ourDocumentOf(entry.kind);
    return ours ? `Compendium.${worldPackId(ours.pack)}.${ours.documentName}.${entry.id}` : null;
  };
  for (const e of documentMatches) {
    const uuid = uuidOf(e);
    if (uuid) targets.set(`${e.module}.${e.pack}.${e.doc}`, uuid);
  }
  for (const u of unmatched) {
    if (u.why !== 'copy') continue;
    const twin = documentMatches.find((e) => e.kind === u.kind && e.nameHash === u.nameHash);
    const uuid = twin && uuidOf(twin);
    if (uuid) targets.set(`${u.module}.${u.pack}.${u.doc}`, uuid);
  }
  for (const s of sceneMatches) targets.set(`Scene:${s.module}:${s.scene}`, `Scene.${s.id}`);
  return targets;
}

const emptyCounts = () => ({ inside: 0, entry: 0, ours: 0, plain: 0 });

/**
 * Rewrite every `@UUID[...]` of one page's HTML.
 * @param {string} html
 * @param {{ pageIds: Set<string>, imported: Map<string, { module: string, pageIds: Set<string> }>,
 *   targets: Map<string, string>, exists?: (uuid: string) => boolean }} ctx
 *   `imported`: the entries this run writes, by `_id`; `exists`: whether a document of ours is in the world (default: yes)
 * @returns {{ html: string, counts: { inside: number, entry: number, ours: number, plain: number } }}
 *   `inside`: relative to this entry, unchanged; `entry`: to an imported entry or page, now in the rulebook pack; `ours`: to a
 *   document of ours; `plain`: no target, replaced by its label (or nothing)
 */
export function rewriteLinks(html, { pageIds, imported, targets, exists = () => true }) {
  const counts = emptyCounts();
  const out = String(html ?? '').replace(UUID_LINK, (token, raw, label) => {
    const plain = () => { counts.plain++; return label ?? ''; };
    const at = raw.indexOf('#');
    const ref = (at < 0 ? raw : raw.slice(0, at)).trim();
    const anchor = at < 0 ? '' : raw.slice(at);
    const labelPart = label === undefined ? '' : `{${label}}`;
    if (ref.startsWith('.')) {
      const page = ref.slice(1);
      if (page && !pageIds.has(page)) return plain();
      counts.inside++;
      return token;
    }
    const parts = ref.split('.');
    if (parts[0] !== 'Compendium' || parts.length < 5) return plain();
    const [, module, pack, documentName, id] = parts;
    if (documentName === 'JournalEntry') {
      const entry = imported.get(id);
      if (!entry || entry.module !== module) return plain();
      let rest = '';
      if (parts.length === 7 && parts[5] === 'JournalEntryPage') {
        if (!entry.pageIds.has(parts[6])) return plain();
        rest = `.JournalEntryPage.${parts[6]}`;
      } else if (parts.length !== 5) return plain();
      counts.entry++;
      return `@UUID[Compendium.${RULEBOOK_PACK_ID}.JournalEntry.${id}${rest}${anchor}]${labelPart}`;
    }
    if (parts.length !== 5) return plain();
    const uuid = targets.get(documentName === 'Scene' ? `Scene:${module}:${id}` : `${module}.${pack}.${id}`);
    if (!uuid || !exists(uuid)) return plain();
    counts.ours++;
    return `@UUID[${uuid}]${labelPart}`;
  });
  return { html: out, counts };
}

/** A style attribute without any declaration that fetches or runs something. */
const safeStyle = (value) => value.split(';').filter((d) => d.trim() && !BAD_STYLE.test(d)).join(';');

/**
 * The DOM pass (file header, step 2). Needs a `DOMParser` (the browser's; linkedom's in tests).
 * @param {string} html
 * @param {string} module the official package whose files a picture may name
 * @returns {{ html: string, kept: string[], dropped: number }} `kept`: the `src` of each `<img>` that stays (one per element)
 */
export function prepareHtml(html, module) {
  const doc = new globalThis.DOMParser().parseFromString(String(html ?? ''), 'text/html');
  const root = doc.body;
  for (const el of [...root.querySelectorAll(DROP_ELEMENTS)]) el.remove();
  const kept = [];
  let dropped = 0;
  for (const el of [...root.querySelectorAll('*')]) {
    if (el.tagName === 'IMG') {
      const src = officialModulePath(el.getAttribute('src'), module);
      if (!src) { dropped++; el.remove(); continue; }
      kept.push(src);
    }
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on') || DROP_ATTRIBUTES.includes(name)) el.removeAttribute(attr.name);
      else if (name === 'href' && (el.tagName !== 'A' || !SAFE_HREF.test(attr.value.trim()))) el.removeAttribute(attr.name);
      else if (name === 'style') {
        const style = safeStyle(attr.value);
        if (style) el.setAttribute('style', style); else el.removeAttribute('style');
      }
    }
    if (el.tagName === 'A' && el.getAttribute('target') === '_blank') el.setAttribute('rel', 'noopener noreferrer');
  }
  return { html: root.innerHTML, kept, dropped };
}

const isRecord = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const int = (v, fallback = 0) => (Number.isInteger(v) ? v : fallback);

/** A string as Foundry stores it: `StringField` trims by default (common/data/fields.mjs `StringField._defaults`, `trim: true`), so the entry name, a page name and a page's HTML lose their edge whitespace on create. */
const stored = (v) => (typeof v === 'string' ? v.trim() : '');

/**
 * What identifies the content of an entry, from its data or from a world document's `toObject()`: the entry's name and, per page
 * by `_id`, name, type, sort, title, text, picture and category. SHA-256 of that, so an edit by hand shows. Strings are read in
 * the form Foundry stores them (trimmed), so the data this importer builds and the document Foundry stores from it hash alike;
 * `src` and `category` read null, '' and absent the same (`src` is `blank: false, nullable`).
 */
export function journalFingerprint(entry) {
  const pages = (Array.isArray(entry?.pages) ? entry.pages : []).filter(isRecord)
    .map((p) => [p._id, stored(p.name), p.type ?? '', int(p.sort), !!p.title?.show, int(p.title?.level, 1), stored(p.text?.content), stored(p.src), stored(p.category)])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return sha256(JSON.stringify([stored(entry?.name), pages]));
}

/** What this importer recorded on an entry it wrote: `{ hash, built }` (see `journalRecord`), `{ hash }` alone from an earlier build, or null. */
const recordOf = (entry) => {
  const flag = importerFlag(entry, JOURNAL_FLAG);
  return isRecord(flag) && typeof flag.hash === 'string' && flag.hash ? flag : null;
};

/**
 * The record kept in the entry's flag. `hash`: the fingerprint of the document as STORED (what an edit by hand is measured
 * against); `built`: the fingerprint of the data this importer built (what the bundle is measured against). They are equal unless
 * Foundry changed something besides trimming on create, in which case the writer re-records `hash` from the stored document.
 */
export const journalRecord = (hash, built = hash) => ({ hash, built });

/**
 * An entry written by an earlier build carries `{ hash }` of the built form only, so a stored document that Foundry normalised
 * reads as edited. Such an entry is untouched when its name is the one this run would write, it holds exactly the pages this run
 * would write, and every page's `_stats.modifiedTime` equals its `createdTime` (an edit sets a later time).
 * @param {object} existing the world document's `toObject()`
 * @param {object} builtData the entry as built from the bundle
 */
export function untouchedSinceWritten(existing, builtData) {
  const pages = Array.isArray(existing?.pages) ? existing.pages.filter(isRecord) : [];
  const ids = (list) => list.map((p) => p._id).sort().join();
  if (!pages.length || stored(existing.name) !== stored(builtData?.name)) return false;
  if (ids(pages) !== ids((builtData?.pages ?? []).filter(isRecord))) return false;
  return pages.every((p) => Number.isFinite(p._stats?.createdTime) && p._stats.modifiedTime === p._stats.createdTime);
}

/**
 * The state of an entry already in the world, and whether its record should be re-written in the new shape.
 * @returns {{ state: 'kept'|'current'|'replace', adopt: boolean, storedHash: string }}
 */
export function judgeExisting(existing, builtData) {
  const storedHash = journalFingerprint(existing);
  const record = recordOf(existing);
  const fresh = journalFingerprint(builtData);
  if (!record) return { state: 'kept', adopt: false, storedHash };
  if (typeof record.built === 'string') {
    if (record.hash !== storedHash) return { state: 'kept', adopt: false, storedHash };
    return { state: record.built === fresh ? 'current' : 'replace', adopt: false, storedHash };
  }
  if (!untouchedSinceWritten(existing, builtData)) return { state: 'kept', adopt: false, storedHash };
  return { state: storedHash === fresh ? 'current' : 'replace', adopt: true, storedHash };
}

/** The `_id`s of the pages an entry's write keeps (text and image pages with an id): a link to any other page has no target. */
const writtenPageIds = (pages) => new Set((Array.isArray(pages) ? pages : []).filter((p) => isRecord(p) && ID.test(p._id) && PAGE_TYPES.includes(p.type)).map((p) => p._id));

/** The entries this run writes, by `_id`, for link rewriting: `{ module, pageIds }`. */
export function importedEntries(found) {
  return new Map(found.map(({ module, official }) => [official._id, { module, pageIds: writtenPageIds(official.pages) }]));
}

/** The official entries the journals recipe names, found in the bundle (any journal pack of the module) by `_id`. */
export function findOfficialEntries(bundle, matches) {
  const out = [];
  for (const m of matches ?? []) {
    let official = null;
    for (const [key, pack] of Object.entries(bundle?.packs ?? {})) {
      if (pack.type !== 'JournalEntry' || !key.startsWith(`${m.module}.`)) continue;
      official = pack.docs.find((d) => d?._id === m.entry) ?? null;
      if (official) break;
    }
    out.push({ ...m, official });
  }
  return out;
}

/**
 * One entry as our world compendium document, with what happened to its links and pictures.
 * @param {object} official the official JournalEntry (bundle shape)
 * @param {string} module
 * @param {{ imported: Map, targets: Map, exists?: Function, clean: (html: string) => string }} ctx
 * @returns {{ data: object, links: object, pictures: { kept: number, dropped: number, paths: string[] }, pages: { text: number, image: number }, skipped: number }}
 */
export function journalData(official, module, { imported, targets, exists, clean }) {
  const pageIds = writtenPageIds(official.pages);
  const links = emptyCounts();
  const pictures = { kept: 0, dropped: 0, paths: [] };
  const pages = { text: 0, image: 0 };
  let skipped = 0;
  const specs = [];
  const shaped = [];
  for (const raw of Array.isArray(official.pages) ? official.pages : []) {
    if (!isRecord(raw) || !ID.test(raw._id) || !PAGE_TYPES.includes(raw.type)) { skipped++; continue; }
    const common = { sort: int(raw.sort), title: { show: !!raw.title?.show, level: int(raw.title?.level, 1) }, ownership: { default: -1 } };
    if (typeof raw.category === 'string' && raw.category) common.category = raw.category;
    if (raw.type === 'text') {
      const rewritten = rewriteLinks(raw.text?.content, { pageIds, imported, targets, exists });
      for (const k of Object.keys(links)) links[k] += rewritten.counts[k];
      const prepared = prepareHtml(rewritten.html, module);
      pictures.kept += prepared.kept.length;
      pictures.dropped += prepared.dropped;
      pictures.paths.push(...prepared.kept);
      // The text pages go through the system's own journal builder (Directive 4): `html` is the cleaned markup, the one place book HTML is stored.
      specs.push({ _id: raw._id, name: text(raw.name), html: clean(prepared.html) });
      shaped.push({ id: raw._id, common });
    } else {
      const src = officialModulePath(raw.src, module);
      if (src) { pictures.kept++; pictures.paths.push(src); } else pictures.dropped++;
      shaped.push({ id: raw._id, page: { _id: raw._id, name: text(raw.name), type: 'image', src, image: { caption: text(raw.image?.caption, 500) }, flags: {}, ...common } });
    }
    pages[raw.type]++;
  }
  const built = new Map(buildPayload('journal', { _id: official._id, name: official.name, pages: specs }, { warnings: [] }).pages.map((p) => [p._id, p]));
  const out = shaped.map(({ id, page, common }) => page ?? { ...built.get(id), ...common });
  const categories = (Array.isArray(official.categories) ? official.categories : []).filter((c) => isRecord(c) && ID.test(c._id))
    .map((c) => ({ _id: c._id, name: text(c.name), sort: int(c.sort) }));
  const data = { _id: official._id, name: text(official.name), sort: int(official.sort), categories, pages: out, flags: {} };
  return { data: withImporterFlags(data, { [JOURNAL_FLAG]: journalRecord(journalFingerprint(data)) }), links, pictures, pages, skipped };
}

const emptyRow = (m) => ({ id: m.entry, module: m.module, book: m.book, state: 'not-in-bundle', name: '', pages: { text: 0, image: 0 }, links: emptyCounts(), pictures: { kept: 0, dropped: 0, missing: 0, paths: [] }, skipped: 0, data: null });

/**
 * The plan: one row per entry of the journals recipe.
 * `world(id)` describes the entry in `world.sourcery-rulebook`, or null: the document's plain data (`toObject()`).
 * @param {{ matches: object[], bundle: object, documentMatches?: object[], unmatched?: object[], sceneMatches?: object[],
 *   world?: (id: string) => object|null, exists?: (uuid: string) => boolean, clean: (html: string) => string, missing?: Set<string> }} args
 * @returns {object[]} `{ id, module, book, state, name, pages, links, pictures: { kept, dropped, missing, paths }, skipped, data }`
 */
export function planOfficialJournals({ matches, bundle, documentMatches = [], unmatched = [], sceneMatches = [], world = () => null, exists, clean, missing = new Set() }) {
  const found = findOfficialEntries(bundle, matches);
  const imported = importedEntries(found.filter((f) => f.official));
  const targets = buildLinkTargets({ documentMatches, unmatched, sceneMatches });
  return found.map((f) => {
    const row = emptyRow(f);
    if (!f.official) return row;
    const built = journalData(f.official, f.module, { imported, targets, exists, clean });
    const existing = world(f.entry);
    const judged = existing ? judgeExisting(existing, built.data) : { state: 'ready', adopt: false, storedHash: '' };
    const { state, adopt, storedHash } = judged;
    const gone = built.pictures.paths.filter((p) => missing.has(p)).length;
    return {
      ...row, state, adopt, storedHash, name: built.data.name, pages: built.pages, links: built.links, skipped: built.skipped, data: built.data,
      pictures: { kept: built.pictures.kept, dropped: built.pictures.dropped, missing: gone, paths: [...new Set(built.pictures.paths)] },
    };
  });
}

/** The distinct picture paths the plan keeps (what to `HEAD` for the missing-file report). */
export function journalPathsToCheck(plan) {
  return new Set(plan.flatMap((r) => r.pictures.paths));
}

const sum = (rows, pick) => rows.reduce((n, r) => n + pick(r), 0);

/**
 * The window's counts and per-entry rows.
 * @returns {{ rows: object[], totals: object, writable: boolean }}
 */
export function journalSummary(plan) {
  const rows = plan.map((r) => ({
    id: r.id, name: r.name, book: r.book, state: r.state, label: JOURNAL_STATES[r.state] ?? r.state,
    pages: `${r.pages.text} text, ${r.pages.image} image${r.skipped ? `, ${r.skipped} left out` : ''}`,
    links: `${r.links.inside} inside, ${r.links.entry} to another entry, ${r.links.ours} to ours, ${r.links.plain} plain text`,
    pictures: `${r.pictures.kept} kept, ${r.pictures.dropped} dropped, ${r.pictures.missing} missing`,
  }));
  const totals = {
    entries: plan.length, pages: sum(plan, (r) => r.pages.text + r.pages.image), skipped: sum(plan, (r) => r.skipped),
    inside: sum(plan, (r) => r.links.inside), entry: sum(plan, (r) => r.links.entry), ours: sum(plan, (r) => r.links.ours), plain: sum(plan, (r) => r.links.plain),
    kept: sum(plan, (r) => r.pictures.kept), dropped: sum(plan, (r) => r.pictures.dropped), missing: sum(plan, (r) => r.pictures.missing),
  };
  return { rows, totals, writable: plan.some((r) => r.state === 'ready' || r.state === 'replace' || r.adopt) };
}

/**
 * Write the plan through `io`: `replaceEntry(data)` (creates the pack when it is missing, deletes the entry of that `_id` when
 * there is one, creates the new one with its ids kept), `adoptEntry(row)` (re-records an untouched entry of an earlier build in the
 * current shape) and `registerPack(count)` (the Sourcery catalog). A `kept` or `current` row is not otherwise touched. Each entry is tried on its own.
 * @returns {Promise<{ rows: object[], written: number, failed: number, adopted: number }>}
 */
export async function writeOfficialJournals(plan, io) {
  let written = 0;
  let failed = 0;
  let adopted = 0;
  const rows = [];
  for (const row of plan) {
    if (row.adopt && row.state === 'current') {
      // Written by an earlier build and untouched (`untouchedSinceWritten`): record it in the current shape, no content write.
      try { await io.adoptEntry(row); adopted++; rows.push({ ...row, adopt: false }); } catch (err) { console.warn('Sprinter Module Transfer | Journal not adopted:', err); failed++; rows.push({ ...row, state: 'failed' }); }
      continue;
    }
    if (row.state !== 'ready' && row.state !== 'replace') { rows.push(row); continue; }
    try {
      await io.replaceEntry(row.data);
      written++;
      rows.push({ ...row, state: 'written' });
    } catch (err) {
      console.warn('Sprinter Module Transfer | Journal not written:', err);
      failed++;
      rows.push({ ...row, state: 'failed' });
    }
  }
  if (written) {
    try { await io.registerPack(); } catch (err) { console.warn('Sprinter Module Transfer | The rulebook pack was not registered in the catalog:', err); }
  }
  return { rows, written, failed, adopted };
}
