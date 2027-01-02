/**
 * tools/official-import/engine/match.mjs
 * PLAN 17.3 (design D5, D6.4). The committed match recipes (`recipes/*.match.json`): their shape, one
 * defensive reader, the name normalisation and hash that pair an official document with ours when its `_id` has changed,
 * and the registration that carries a wall of ours, in squares of our printed grid, onto the official picture.
 *
 * Nothing in a recipe is text: our ids, the official package and document `_id`s, SHA-256 hashes and numbers. A string that
 * is none of those drops its entry (the reader is the first half of D3 guard 5; the string-walk test is the second).
 *
 * File:  { "format": "scenes", "version": 1, "modules": [ { id, version } ]?, "entries": [ Entry ] }
 *   modules  the module versions the recipe was made against (18.5, D8); optional, read by `readRecipeModules`
 * Scene entry (format "scenes"):
 *   { id, module, scene, nameHash, src, px: [w, h], grid, reg? }
 *   id        our book map id (`dccmap` and ten digits)
 *   module    the official package id the scene comes from
 *   scene     the official Scene `_id` (16 of [A-Za-z0-9]); tried first
 *   nameHash  `nameHash(scene.name)`; tried when the `_id` is gone (a module update)
 *   src       SHA-256 of the base name of the scene's background file (`levels[0].background.src`), to notice a new picture
 *   px        the official scene's `width`, `height` (the frame `reg` is measured in)
 *   grid      the official scene's `grid.size`
 *   reg       only where our walls are carried onto their picture (D6.4 a): `{ turn, scale: [sx, sy], ox, oy }`, see
 *             `registeredPoint`. Two scales, because a printed map can be stretched one way: our grid then has non-square
 *             cells that 10.94 D4 resampled square, while their art is square (measured on seven core maps, 17.3)
 */
import { firstScalar, proseText } from '#system/src/utils/first-scalar.mjs';
import { sha256 } from '#system/src/sourcery/hash.mjs';
import { ART_KINDS } from './art-kinds.mjs';
import { readRecipeModules } from './recipe-modules.mjs';

/** The recipe formats this reader knows; 17.5 adds `documents`, `journals` and `unmatched` (the official documents no entry of ours pairs). */
export const MATCH_FORMATS = Object.freeze(['scenes', 'documents', 'journals', 'unmatched', 'art']);
/**
 * Every key a document entry may carry (D5, 17.7b D8.2a.4). `items` (a mob's embedded attacks, our `_id` to theirs) and
 * `name: false` (the module's name is not ours: the PDF keeps the name) are the two a text source reads.
 */
export const DOCUMENT_MATCH_KEYS = Object.freeze(['id', 'kind', 'module', 'pack', 'doc', 'nameHash', 'items', 'name']);
/** Every key a journal entry may carry (D5). */
export const JOURNAL_MATCH_KEYS = Object.freeze(['module', 'entry', 'book']);
/** Every key an unmatched entry may carry (D5, with the kind 17.9 counts by). */
export const UNMATCHED_MATCH_KEYS = Object.freeze(['kind', 'module', 'pack', 'doc', 'nameHash', 'why']);
/**
 * Why an official document has no document of ours (D5; `copy` added by 17.5): `official-only` (row 17.9 authors it),
 * `variant` (a level or floor variant of a mob or crawler; 17.9 decides per family whether it needs a spec of its own),
 * `copy` (another official copy of its name is matched; nothing to author).
 */
export const UNMATCHED_WHY = Object.freeze(['official-only', 'variant', 'copy']);
/** The kinds a document entry may name: one word each, our canon document kinds (a word, never text). */
export const DOCUMENT_KINDS = Object.freeze(['skill', 'spell', 'race', 'class', 'mob', 'table', 'condition', 'achievement', 'gear', 'pregen']);
/** The official packs a document entry may name: the pack names the official modules use (words, never text). */
export const DOCUMENT_PACKS = Object.freeze(['actors', 'mobs', 'gear', 'effects', 'tables']);
/**
 * Every key an art entry may carry (17.21, art design D2): `img` and `token` are `{ dir, file }` (`file` is
 * `fileHash` of the picture's decoded base name), `none` records a deliberate "no official art" and excludes both.
 */
export const ART_MATCH_KEYS = Object.freeze(['id', 'kind', 'module', 'img', 'token', 'none']);
/** The folders of an official module an art entry may name a picture in (words, never text). */
export const ART_DIRS = Object.freeze(['tokens', 'portraits', 'images']);
/** Our canon document id: `dcc`, the kind's letters and ten lower-case letters or digits (`dccskl0000000001`, `dcctbl0258aae54f`). */
export const CANON_DOCUMENT_ID = /^dcc[a-z]+[0-9a-z]{10}$/;
/** A book id as `BOOKS` spells it (checked against `BOOKS` by the recipes test, not here, to keep the engine light). */
export const BOOK_ID = /^[a-z]+$/;
/** Version of every match recipe file. */
export const MATCH_VERSION = 1;
/** Every key a scene entry may carry; any other drops the entry. */
export const SCENE_MATCH_KEYS = Object.freeze(['id', 'module', 'scene', 'nameHash', 'src', 'px', 'grid', 'reg']);
/** Every key of a registration. */
export const REG_KEYS = Object.freeze(['turn', 'scale', 'ox', 'oy']);
/** How far our upright picture is turned to lie on theirs, degrees counter-clockwise as viewed (the maps recipe's convention). */
export const REG_TURNS = Object.freeze([0, 90, 180, 270]);
/** Each of a registration's `scale` pair (our square along our x, along our y, in their grid cells) must lie within this factor of 1. */
export const REG_MAX_SCALE_FACTOR = 4;

/** The core module: the copy a name's identical copies pair with (Question 6344 b). */
export const CORE_MODULE = 'dungeon-crawler-carl-core-rulebook';
/** The official module whose copy is the twin of a document of ours anchored in a book (`BOOKS` id): the starter box's books are the starter set's. */
export const BOOK_MODULE = Object.freeze({
  core: CORE_MODULE,
  survival: 'dungeon-crawler-carl-starter-set',
  crawlers: 'dungeon-crawler-carl-starter-set',
  toolkit: 'dungeon-crawler-carl-starter-set',
  atlas: 'dungeon-crawler-carl-starter-set',
  par: 'dungeon-crawler-carl-starter-set',
  pregens: 'dungeon-crawler-carl-starter-set'
});
/** Foundry's document `_id`: 16 letters and digits. */
export const DOCUMENT_ID = /^[A-Za-z0-9]{16}$/;
/** Our book map id. */
export const MAP_ID = /^dccmap\d{10}$/;
/** A package id: lower-case words joined by hyphens (Foundry's own rule is looser; ours is what the two modules use). */
export const PACKAGE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** A SHA-256 in lower-case hex. */
export const HASH = /^[0-9a-f]{64}$/;

const MAX_ENTRIES = 5000;
const MAX_PX = 16384;
const MAX_ITEM_PAIRS = 200;
const MAX_GRID = 1024;
const MIN_GRID = 20;

const isRecord = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const str = (raw) => { const v = firstScalar(raw); return typeof v === 'string' ? v.trim() : ''; };

/**
 * A document name reduced to what survives a respelling of case, spacing and punctuation: Unicode letters folded to their
 * base form, lower case, `a-z` and `0-9` only. It is what `nameHash` hashes, and how a document whose `_id` changed is found by name.
 * @param {*} name
 * @returns {string}
 */
export function normaliseName(name) {
  const s = proseText(name).normalize('NFKD').toLowerCase();
  let out = '';
  for (const ch of s) if ((ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9')) out += ch;
  return out;
}

/** SHA-256 of `normaliseName(name)`; an empty name has no hash (`''`). */
export const nameHash = (name) => { const n = normaliseName(name); return n ? sha256(n) : ''; };

/** SHA-256 of a picture path's base name (the part after the last `/`, query dropped); `''` for no path. */
export function srcHash(src) {
  const path = proseText(src).split('?')[0];
  const base = path.slice(path.lastIndexOf('/') + 1);
  return base ? sha256(base) : '';
}

/**
 * SHA-256 of a picture's base name as the file is called on disk: the part after the last `/`, percent-decoded (a path
 * that spells `%20` and one that spells a space name the same file); a malformed escape hashes the raw name. `''` for none.
 * @param {*} pathOrName
 * @returns {string}
 */
export function fileHash(pathOrName) {
  const path = proseText(pathOrName);
  const base = path.slice(path.lastIndexOf('/') + 1);
  if (!base) return '';
  try { return sha256(decodeURIComponent(base)); } catch { return sha256(base); }
}

function readReg(raw) {
  if (!isRecord(raw) || Object.keys(raw).some((k) => !REG_KEYS.includes(k))) return null;
  const { turn, scale, ox, oy } = raw;
  if (!REG_TURNS.includes(turn) || ![ox, oy].every(num) || !Array.isArray(scale) || scale.length !== 2 || !scale.every(num)) return null;
  if (scale.some((s) => s <= 1 / REG_MAX_SCALE_FACTOR || s >= REG_MAX_SCALE_FACTOR)) return null;
  if (Math.abs(ox) > MAX_PX * 2 || Math.abs(oy) > MAX_PX * 2) return null;
  return { turn, scale: [...scale], ox, oy };
}

function readSceneEntry(raw) {
  if (!isRecord(raw)) return { problem: 'entry is not an object' };
  const id = str(raw.id);
  const lead = MAP_ID.test(id) ? id : '?';
  const drop = (why) => ({ problem: `${lead}: entry dropped, ${why}` });
  if (!MAP_ID.test(id)) return drop('id must be dccmap and ten digits');
  const stray = Object.keys(raw).find((k) => !SCENE_MATCH_KEYS.includes(k));
  if (stray) return drop('unknown key');
  const module = str(raw.module);
  if (!PACKAGE_ID.test(module) || module.length > 64) return drop('module must be a package id');
  const scene = str(raw.scene);
  if (!DOCUMENT_ID.test(scene)) return drop('scene must be a document _id');
  if (typeof raw.nameHash !== 'string' || !HASH.test(raw.nameHash)) return drop('nameHash must be a SHA-256');
  if (typeof raw.src !== 'string' || !HASH.test(raw.src)) return drop('src must be a SHA-256');
  const px = raw.px;
  if (!Array.isArray(px) || px.length !== 2 || !px.every((v) => int(v, 1, MAX_PX))) return drop('px must be two whole numbers');
  if (!int(raw.grid, MIN_GRID, MAX_GRID)) return drop('grid must be a whole number of pixels');
  const entry = { id, module, scene, nameHash: raw.nameHash, src: raw.src, px: [...px], grid: raw.grid };
  if (raw.reg !== undefined) {
    const reg = readReg(raw.reg);
    if (!reg) return drop('reg malformed');
    entry.reg = reg;
  }
  return { entry };
}

function readDocumentEntry(raw) {
  if (!isRecord(raw)) return { problem: 'entry is not an object' };
  const id = str(raw.id);
  const lead = CANON_DOCUMENT_ID.test(id) ? id : '?';
  const drop = (why) => ({ problem: `${lead}: entry dropped, ${why}` });
  if (!CANON_DOCUMENT_ID.test(id)) return drop('id must be a canon document id');
  const stray = Object.keys(raw).find((k) => !DOCUMENT_MATCH_KEYS.includes(k));
  if (stray) return drop('unknown key');
  if (!DOCUMENT_KINDS.includes(raw.kind)) return drop('kind is not a known word');
  const module = str(raw.module);
  if (!PACKAGE_ID.test(module) || module.length > 64) return drop('module must be a package id');
  if (!DOCUMENT_PACKS.includes(raw.pack)) return drop('pack is not a known word');
  const doc = str(raw.doc);
  if (!DOCUMENT_ID.test(doc)) return drop('doc must be a document _id');
  if (typeof raw.nameHash !== 'string' || !HASH.test(raw.nameHash)) return drop('nameHash must be a SHA-256');
  const entry = { id, kind: raw.kind, module, pack: raw.pack, doc, nameHash: raw.nameHash };
  if (raw.name !== undefined) {
    if (raw.name !== false) return drop('name may only be false');
    entry.name = false;
  }
  if (raw.items !== undefined) {
    if (raw.kind !== 'mob') return drop('items belong to a mob entry');
    if (!isRecord(raw.items)) return drop('items must be a record');
    const pairs = Object.entries(raw.items);
    if (pairs.length > MAX_ITEM_PAIRS) return drop('items has too many pairs');
    if (!pairs.every(([ours, theirs]) => DOCUMENT_ID.test(ours) && typeof theirs === 'string' && DOCUMENT_ID.test(theirs))) return drop('items must pair document ids');
    if (new Set(pairs.map(([, theirs]) => theirs)).size !== pairs.length) return drop('items repeats an item of the module');
    if (pairs.length) entry.items = Object.fromEntries(pairs);
  }
  return { entry };
}

function readArtPicture(raw, dirs) {
  if (!isRecord(raw) || Object.keys(raw).sort().join() !== 'dir,file') return null;
  if (!dirs.includes(raw.dir) || typeof raw.file !== 'string' || !HASH.test(raw.file)) return null;
  return { dir: raw.dir, file: raw.file };
}

function readArtEntry(raw) {
  if (!isRecord(raw)) return { problem: 'entry is not an object' };
  const id = str(raw.id);
  const lead = CANON_DOCUMENT_ID.test(id) ? id : '?';
  const drop = (why) => ({ problem: `${lead}: entry dropped, ${why}` });
  if (!CANON_DOCUMENT_ID.test(id)) return drop('id must be a canon document id');
  const stray = Object.keys(raw).find((k) => !ART_MATCH_KEYS.includes(k));
  if (stray) return drop('unknown key');
  const def = ART_KINDS[raw.kind];
  if (!def) return drop('kind is not an art kind');
  const module = str(raw.module);
  if (!PACKAGE_ID.test(module) || module.length > 64) return drop('module must be a package id');
  const entry = { id, kind: raw.kind, module };
  if (raw.none !== undefined) {
    if (raw.none !== true) return drop('none may only be true');
    if (raw.img !== undefined || raw.token !== undefined) return drop('none excludes img and token');
    entry.none = true;
    return { entry };
  }
  if (raw.img !== undefined) {
    const img = readArtPicture(raw.img, ART_DIRS);
    if (!img) return drop('img must be a folder and a SHA-256');
    entry.img = img;
  }
  if (raw.token !== undefined) {
    if (!def.actor) return drop('a token belongs to an actor kind');
    const token = readArtPicture(raw.token, ['tokens']);
    if (!token) return drop('token must be the tokens folder and a SHA-256');
    entry.token = token;
  }
  if (!entry.img && !entry.token) return drop('entry holds no picture and is not none');
  return { entry };
}

function readJournalEntry(raw) {
  if (!isRecord(raw)) return { problem: 'entry is not an object' };
  const entry = str(raw.entry);
  const lead = DOCUMENT_ID.test(entry) ? entry : '?';
  const drop = (why) => ({ problem: `${lead}: entry dropped, ${why}` });
  if (!DOCUMENT_ID.test(entry)) return drop('entry must be a document _id');
  const stray = Object.keys(raw).find((k) => !JOURNAL_MATCH_KEYS.includes(k));
  if (stray) return drop('unknown key');
  const module = str(raw.module);
  if (!PACKAGE_ID.test(module) || module.length > 64) return drop('module must be a package id');
  const book = str(raw.book);
  if (!BOOK_ID.test(book)) return drop('book must be a BOOKS id');
  return { entry: { module, entry, book } };
}

function readUnmatchedEntry(raw) {
  if (!isRecord(raw)) return { problem: 'entry is not an object' };
  const doc = str(raw.doc);
  const lead = DOCUMENT_ID.test(doc) ? doc : '?';
  const drop = (why) => ({ problem: `${lead}: entry dropped, ${why}` });
  if (!DOCUMENT_ID.test(doc)) return drop('doc must be a document _id');
  const stray = Object.keys(raw).find((k) => !UNMATCHED_MATCH_KEYS.includes(k));
  if (stray) return drop('unknown key');
  if (!DOCUMENT_KINDS.includes(raw.kind)) return drop('kind is not a known word');
  const module = str(raw.module);
  if (!PACKAGE_ID.test(module) || module.length > 64) return drop('module must be a package id');
  if (!DOCUMENT_PACKS.includes(raw.pack)) return drop('pack is not a known word');
  if (typeof raw.nameHash !== 'string' || !HASH.test(raw.nameHash)) return drop('nameHash must be a SHA-256');
  if (!UNMATCHED_WHY.includes(raw.why)) return drop('why is not a known word');
  return { entry: { kind: raw.kind, module, pack: raw.pack, doc, nameHash: raw.nameHash, why: raw.why } };
}

const ENTRY_READERS = Object.freeze({ scenes: readSceneEntry, documents: readDocumentEntry, journals: readJournalEntry, unmatched: readUnmatchedEntry, art: readArtEntry });
/** The key an entry is known by (a second entry with the same key is ignored). */
const ENTRY_KEY = Object.freeze({ scenes: 'id', documents: 'id', journals: 'entry', unmatched: 'doc', art: 'id' });
/** The official document an entry names (a second entry naming it is ignored). */
const OFFICIAL_KEY = Object.freeze({
  scenes: (e) => `${e.module}.${e.scene}`,
  documents: (e) => `${e.module}.${e.pack}.${e.doc}`,
  journals: (e) => `${e.module}.${e.entry}`,
  unmatched: (e) => `${e.module}.${e.pack}.${e.doc}`,
  // Two of our documents may share one picture file (one crawler token serves three levels), so an art entry is keyed by our id only.
  art: (e) => `art.${e.id}`
});

/**
 * Sanitise a match recipe file. A malformed entry is dropped with one problem line naming only our id; a second entry for
 * the same id, or for the same official document, keeps the first.
 * @param {*} raw the parsed JSON
 * @returns {{ format: string, entries: object[], modules: { id: string, version: string }[], problems: string[] }} `modules`: the module versions the recipe was drafted against (D8), `[]` when the file has none
 */
export function readMatchFile(raw) {
  const { modules, problems: moduleProblems } = readRecipeModules(raw);
  const problems = [...moduleProblems];
  const format = isRecord(raw) && MATCH_FORMATS.includes(raw.format) ? raw.format : '';
  let list = [];
  if (!isRecord(raw) || !Array.isArray(raw.entries)) problems.push('match file has no entries array');
  else if (!format) problems.push('match file has an unknown format');
  else if (raw.version !== MATCH_VERSION) problems.push('match file version is not 1');
  else if (raw.entries.length > MAX_ENTRIES) problems.push('match file has too many entries');
  else list = raw.entries;
  const entries = [];
  const seen = new Set();
  const seenDoc = new Set();
  for (const r of list) {
    const res = ENTRY_READERS[format](r);
    if (!res.entry) { problems.push(res.problem); continue; }
    const key = res.entry[ENTRY_KEY[format]];
    const doc = OFFICIAL_KEY[format](res.entry);
    if (seen.has(key)) { problems.push(`${key}: duplicate entry ignored`); continue; }
    if (seenDoc.has(doc)) { problems.push(`${key}: module document already matched, entry ignored`); continue; }
    seen.add(key);
    seenDoc.add(doc);
    entries.push(res.entry);
  }
  return { format, entries, modules, problems };
}

/**
 * Where a point of our map lands on the official picture (D6.4 a): our upright grid point `(gx, gy)`, in squares from our
 * first full grid line (the maps recipe's wall unit), scaled to `scale[0] * grid` pixels a square along our x and
 * `scale[1] * grid` along our y, turned by `reg.turn` (counter-clockwise as viewed, y down) and moved by `(reg.ox, reg.oy)`. The result is relative to the picture's top-left corner
 * in the scene's own pixels (`dimensions.sceneX`, `sceneY` are added by the caller).
 * @param {{turn: number, scale: number[], ox: number, oy: number}} reg
 * @param {number} grid the official scene's `grid.size`
 * @param {number} gx
 * @param {number} gy
 * @returns {{x: number, y: number}}
 */
export function registeredPoint(reg, grid, gx, gy) {
  const x = gx * reg.scale[0] * grid;
  const y = gy * reg.scale[1] * grid;
  const [u, v] = reg.turn === 90 ? [y, -x] : reg.turn === 180 ? [-x, -y] : reg.turn === 270 ? [-y, x] : [x, y];
  return { x: reg.ox + u, y: reg.oy + v };
}

/**
 * The official documents of a bundle, indexed to find the one a recipe entry names (17.8: the text source and the cross-check
 * read the same way). `byKey` is `<module>.<pack>.<_id>`; `byName` is `<module>.<pack>:<nameHash>`, null where two documents of a
 * pack share a name. `journalIds` is `<module>.<_id>` of every JournalEntry (the books a module prints).
 * @param {{ packs?: object }} bundle a read bundle
 * @returns {{ byKey: Map<string, object>, byName: Map<string, object|null>, journalIds: Set<string> }}
 */
export function indexBundle(bundle) {
  const byKey = new Map();
  const byName = new Map();
  const journalIds = new Set();
  for (const [packKey, pack] of Object.entries(bundle?.packs ?? {})) {
    for (const doc of pack.docs ?? []) {
      byKey.set(`${packKey}.${doc._id}`, doc);
      if (pack.type === 'JournalEntry') journalIds.add(`${packKey.slice(0, packKey.lastIndexOf('.'))}.${doc._id}`);
      const hash = nameHash(doc.name);
      if (hash) byName.set(`${packKey}:${hash}`, byName.has(`${packKey}:${hash}`) ? null : doc);
    }
  }
  return { byKey, byName, journalIds };
}

/** The official document a document entry names: its `_id` first, its name hash within the same pack when a module update changed the `_id`. */
export const officialDocumentOf = (index, entry) => index.byKey.get(`${entry.module}.${entry.pack}.${entry.doc}`) ?? index.byName.get(`${entry.module}.${entry.pack}:${entry.nameHash}`) ?? null;
