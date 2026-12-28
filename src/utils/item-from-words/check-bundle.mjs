/**
 * src/utils/item-from-words/check-bundle.mjs
 * Checking a bundle of specs (10.97 section 3.8): an achievement, boxes and prizes of every prize kind that one request
 * wrote. `parseBundle` reads the untrusted wire or file form; `checkBundle` runs every document through `checkDraft` with the
 * bundle's other documents as `pending`, so a reference between them resolves to "made with this bundle", then works out the
 * order the documents must be created in. Never throws; nothing here creates a document. Pure.
 */
import { firstScalar, proseText } from '../first-scalar.mjs';
import { slugifyIdentifier } from '../identifier.mjs';
import { stripControls } from '../../sourcery/text.mjs';
import { checkDraft } from './check-draft.mjs';
import { WORLD_RESOLVER } from './check-references.mjs';
import { PENDING_TYPES } from './draft-fields.mjs';
import { isPlainObject } from './check-reading.mjs';

/** Most documents a bundle keeps. */
const BUNDLE_DOCUMENTS_MAX = 50;

/**
 * The draft types a bundle may create, each with its creation tier, earliest first: effects, then prizes, then boxes (in
 * dependency order, tier `BOX_TIER`), then the achievement. A box is a `loot` document with `lootType: 'box'`.
 */
const CREATION_TIERS = Object.freeze({ buff: 0, debuff: 0, gear: 1, weapon: 1, loot: 1, achievement: 3 });
export const PRIZE_KINDS = Object.keys(CREATION_TIERS);
export const BOX_TIER = 2;
export const ACHIEVEMENT_TIER = CREATION_TIERS.achievement;

/** What goes between a taken identifier and the number that makes it free (`foam-finger-2`). */
const IDENTIFIER_SUFFIX_SEPARATOR = '-';

/** The first free identifier: `base` itself, else `base-2`, `base-3`, ... */
function nextFreeIdentifier(base, isTaken) {
  let id = base;
  for (let n = 2; isTaken(id); n++) id = `${base}${IDENTIFIER_SUFFIX_SEPARATOR}${n}`;
  return id;
}

/**
 * The catalog kind a document of a draft type is looked up in (`gear`, `weapon`, `loot` and a box are all `items`); an achievement
 * has none, so nothing it could be confused with is compared.
 */
const KIND_OF_TYPE = Object.freeze(Object.fromEntries(Object.entries(PENDING_TYPES).flatMap(([kind, types]) => types.map((type) => [type, kind]))));

/** An id-like value (`type`, `identifier`): the first value of an array or comma list. */
const text = (raw) => {
  const value = firstScalar(raw);
  return typeof value === 'string' ? stripControls(value).trim() : '';
};

/** Human text (a name, the summary, a note): a comma in it is not a list. */
const prose = (raw) => stripControls(proseText(raw)).trim();

/** One document as the bundle gave it: `{ type, name, description, identifier, system }`, or `{ ..., broken }` when it cannot be read. */
function readDocument(raw) {
  if (!isPlainObject(raw)) return { type: '', name: '', description: '', identifier: '', system: {}, broken: 'the document is not an object' };
  // A structured-output enum may come back in another case: the type is read case-blind
  const doc = { type: text(raw.type).toLowerCase(), name: prose(raw.name), description: typeof raw.description === 'string' ? raw.description : '', identifier: text(raw.identifier), system: {} };
  // A document an earlier read marked broken stays broken: the mark is read as prose, never trusted as more than text
  if (typeof raw.broken === 'string' && prose(raw.broken)) return { ...doc, broken: prose(raw.broken) };
  let system = raw.system;
  if (raw.system_json !== undefined) {
    if (typeof raw.system_json !== 'string') return { ...doc, broken: 'system_json is not text' };
    try {
      system = JSON.parse(raw.system_json);
    } catch (err) {
      return { ...doc, broken: `system_json is not valid JSON: ${err.message}` };
    }
  }
  if (raw.unexpressed !== undefined) doc.unexpressed = raw.unexpressed;
  if (system === undefined) return doc;
  if (!isPlainObject(system)) return { ...doc, broken: 'the system is not an object' };
  return { ...doc, system };
}

/**
 * Read a bundle: the wire form (each document's `system` as a `system_json` string) or the file form (`system` as an object, or
 * `system_json` too). A document that cannot be read is kept with `broken` set, so the review shows it.
 * @param {*} raw a JSON string or the parsed object
 * @returns {{ ok: true, bundle: { summary: string, unexpressed: string[], documents: object[], documentsUnread?: number } }|{ ok: false, reason: string }}
 */
export function parseBundle(raw) {
  let data = raw;
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw);
    } catch (err) {
      return { ok: false, reason: `not valid JSON: ${err.message}` };
    }
  }
  if (!isPlainObject(data)) return { ok: false, reason: 'a bundle is a JSON object' };
  if (!Array.isArray(data.documents)) return { ok: false, reason: 'a bundle holds a "documents" list' };
  const unexpressed = (Array.isArray(data.unexpressed) ? data.unexpressed : []).map(prose).filter(Boolean);
  // The count of documents left unread is kept (and added to by a second read), so the review can say so
  const unread = data.documents.length - BUNDLE_DOCUMENTS_MAX + (Number.isInteger(data.documentsUnread) && data.documentsUnread > 0 ? data.documentsUnread : 0);
  const bundle = { summary: prose(data.summary), unexpressed, documents: data.documents.slice(0, BUNDLE_DOCUMENTS_MAX).map(readDocument) };
  if (unread > 0) bundle.documentsUnread = unread;
  return { ok: true, bundle };
}

/** Whether a document is a loot box: loot whose `lootType` is `box`. */
const isBoxDocument = (doc) => doc.type === 'loot' && text(doc.system?.lootType).toLowerCase() === 'box';

/** The first back edge of the box graph (`edges[i]` = indexes of the boxes box `i` holds), as `[from, to]`, or null. */
function findBackEdge(edges) {
  const state = new Map();
  const visit = (i) => {
    state.set(i, 'open');
    for (const j of edges.get(i) ?? []) {
      if (state.get(j) === 'open') return [i, j];
      if (!state.has(j)) {
        const back = visit(j);
        if (back) return back;
      }
    }
    state.set(i, 'done');
    return null;
  };
  for (const i of edges.keys()) {
    if (state.has(i)) continue;
    const back = visit(i);
    if (back) return back;
  }
  return null;
}

/**
 * @param {{ summary?: string, unexpressed?: string[], documents: object[], documentsUnread?: number }} bundle from `parseBundle`
 * @param {{ resolve?: object }} [options] the catalog reads `checkDraft` takes
 * @returns {{ summary: string, unexpressed: string[],
 *   entries: Array<{ index: number, type: string, identifier: string, writtenAs: string, check: object|null, omitted: false, broken: string|null, tier: number }>,
 *   order: number[], warnings: Array<{ path: string, message: string, code: string }> }}
 *   `identifier` is the one the document is created under and `writtenAs` the reply's own (they differ when an existing document held it);
 *   `tier` is the creation tier (-1 for a broken entry); `order` lists the entries with a `check` in creation order. An entry with `broken` and no `check` is never created;
 *   a box in a cycle keeps its `check`, with the reference that closes the cycle left unresolved, and carries `broken` too.
 */
export function checkBundle(bundle, { resolve } = {}) {
  const documents = (Array.isArray(bundle?.documents) ? bundle.documents : []).map((doc) => (isPlainObject(doc) ? doc : { broken: 'the document is not an object' }));
  const warnings = [];
  const warn = (index, message, code) => warnings.push({ path: `documents[${index}]`, message, code });
  const entries = documents.map((doc, index) => ({
    // The one identifier a document is created under (`checkDraft` writes the slug of `identifier`; without one the name's slug is made at creation)
    index, type: doc.type ?? '', identifier: slugifyIdentifier(doc.identifier) || slugifyIdentifier(doc.name), check: null, omitted: false, broken: doc.broken ?? null, tier: -1
  }));
  const unread = Number.isInteger(bundle?.documentsUnread) ? bundle.documentsUnread : 0;
  if (unread > 0) warnings.push({ path: 'documents', message: `${unread} ${unread === 1 ? 'document' : 'documents'} past the first ${BUNDLE_DOCUMENTS_MAX} ${unread === 1 ? 'was' : 'were'} not read`, code: 'unread' });
  const readable = [];
  documents.forEach((doc, index) => {
    if (doc.broken) return;
    if (!PRIZE_KINDS.includes(doc.type)) {
      entries[index].broken = `"${doc.type}" is not a prize kind; use ${PRIZE_KINDS.join(', ')}`;
      return;
    }
    entries[index].type = isBoxDocument(doc) ? 'box' : doc.type; // the type other documents' references see
    entries[index].tier = isBoxDocument(doc) ? BOX_TIER : CREATION_TIERS[doc.type];
    readable.push(index);
  });

  // The identifiers the readable documents declare; a second document with the same one never wins a reference.
  const pending = new Map();
  const first = new Map();
  for (const index of readable) {
    const { identifier, type } = entries[index];
    if (!identifier) continue;
    if (pending.has(identifier)) warn(index, `the identifier "${identifier}" is also used by document ${first.get(identifier)}; references go to the first`, 'duplicate');
    else {
      pending.set(identifier, type);
      first.set(identifier, index);
    }
  }

  // A document whose identifier an existing document of its kind already holds (play resolves an identifier to the first match)
  // is created under the next free one, and the bundle's references to the original go to it. Compared: the kind a lookup of the
  // document's type searches (`KIND_OF_TYPE`) in the world's Items and the catalog, nothing of another kind.
  const find = { ...WORLD_RESOLVER, ...(resolve && typeof resolve === 'object' ? resolve : {}) }.find;
  const existing = (kind, identifier) => {
    try {
      return find(kind, identifier);
    } catch {
      return null;
    }
  };
  const original = new Map(readable.map((index) => [index, entries[index].identifier]));
  for (const entry of entries) entry.writtenAs = entry.identifier;
  const claimed = new Set(readable.map((index) => entries[index].identifier));
  const renamed = new Map();
  for (const index of readable) {
    const identifier = original.get(index);
    const kind = KIND_OF_TYPE[entries[index].type];
    const holder = identifier && kind ? existing(kind, identifier) : null;
    if (!holder) continue;
    const fresh = nextFreeIdentifier(identifier, (candidate) => claimed.has(candidate) || !!existing(kind, candidate));
    claimed.add(fresh);
    entries[index].identifier = fresh;
    if (first.get(identifier) === index) renamed.set(identifier, fresh);
    warn(index, `the identifier "${identifier}" is already held by "${holder.name ?? identifier}"; this document is created as "${fresh}" and the bundle's references to it go there`, 'taken');
  }
  const owner = new Map([...first.values()].map((index) => [entries[index].identifier, index]));

  const blocked = new Map();
  const run = (index) => {
    const doc = documents[index];
    const visible = new Map([...pending].filter(([identifier]) => !blocked.get(index)?.has(identifier)));
    const { type, name, description, identifier, system, unexpressed } = doc;
    const createdAs = entries[index].identifier === original.get(index) ? identifier : entries[index].identifier; // as written unless a free one was found
    entries[index].check = checkDraft({ type, name, description, identifier: createdAs, system, unexpressed }, { resolve, pending: visible, renamed, allowExtended: true });
  };
  readable.forEach(run);

  // A box that holds itself, directly or through other boxes, cannot be created before what it holds: cut the back reference.
  const boxEdges = () => new Map(readable.filter((i) => entries[i].tier === BOX_TIER).map((i) => [i, [...new Set(
    entries[i].check.pendingRefs.map((ref) => owner.get(ref.identifier)).filter((target) => entries[target].tier === BOX_TIER))]]));
  for (let back = findBackEdge(boxEdges()); back; back = findBackEdge(boxEdges())) {
    const [from, to] = back;
    if (!blocked.has(from)) blocked.set(from, new Set());
    blocked.get(from).add(original.get(to));
    entries[from].broken = `this box holds "${entries[to].identifier}", which holds it again; the reference was left unresolved`;
    warn(from, entries[from].broken, 'broken');
    run(from);
  }

  // Creation order: effects, prizes, boxes (a box after the boxes it holds), achievement; the reply's order breaks ties.
  const order = [];
  const placed = new Set();
  const place = (index) => {
    if (placed.has(index)) return;
    placed.add(index);
    for (const ref of entries[index].check.pendingRefs) {
      const target = owner.get(ref.identifier);
      if (target !== undefined && entries[target].check && entries[target].tier <= entries[index].tier) place(target);
    }
    order.push(index);
  };
  const withCheck = readable.filter((i) => entries[i].check);
  for (const tier of [0, 1, BOX_TIER, ACHIEVEMENT_TIER]) withCheck.filter((i) => entries[i].tier === tier).forEach(place);

  // A prize, box or effect nothing refers to may stand alone, but the GM should know.
  const referenced = new Set(withCheck.flatMap((i) => entries[i].check.pendingRefs.map((ref) => owner.get(ref.identifier))));
  if (withCheck.length > 1) {
    for (const index of withCheck) {
      if (entries[index].tier !== ACHIEVEMENT_TIER && !referenced.has(index)) warn(index, `nothing in this bundle refers to "${entries[index].identifier}"; it will stand alone`, 'note');
    }
  }

  return { summary: prose(bundle?.summary), unexpressed: Array.isArray(bundle?.unexpressed) ? bundle.unexpressed.map(prose).filter(Boolean) : [], entries, order, warnings };
}
