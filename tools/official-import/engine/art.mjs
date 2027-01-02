/**
 * tools/official-import/engine/art.mjs
 * PLAN 17.6 (design D7, Question 6335 a), 17.22 (art design D2, D4). Art on our documents. The
 * plan is built from `art.match.json` (our id to the hashes of the pictures in the installed modules' folders; `resolveArt`
 * against the folder listing), with no bundle: the official picture (a path `modules/<its module>/…`, by reference to the
 * installed module) becomes ours on the world compendium document, on the world actors made from it and on the tokens already
 * placed for those actors. An entry marked `none` (a deliberate "no official art": the publisher's generic placeholder) takes
 * back what this importer set earlier. Pure against an injected `io`; the Foundry side is foundry/art-io.mjs.
 *
 * What is replaced: a picture that is still ours by default (empty, a Foundry core icon, or a file of this system) or one this
 * importer set earlier (the value it recorded in the `officialArt` flag). A picture the GM chose is never replaced. A path whose
 * file the server does not serve is reported and nothing is written for that document.
 */
import { isDefaultPicture } from '#system/src/sourcery/default-picture.mjs';
import { ART_FLAG, importerFlagPath } from './flags.mjs';
import { ART_KINDS } from './art-kinds.mjs';

/** The index field the Foundry side reads the flag through. */
export const ART_FLAG_FIELD = importerFlagPath(ART_FLAG);

/** The words of an entry's state, as the window shows them. */
export const ART_STATES = Object.freeze({
  ready: 'art to set',
  current: 'already set',
  kept: 'kept (picture chosen by hand)',
  'no-art': 'no module art (core icon only)',
  'no-doc': 'not in the world yet',
  'missing-art': 'picture missing',
  withdraw: 'picture to withdraw',
  withdrawn: 'withdrawn (back to the default picture)',
  failed: 'failed',
  written: 'written',
});

/**
 * The value an update puts where the document class's own default picture goes (a withdrawal). Only the Foundry side knows the
 * default (`getDefaultArtwork`), so it replaces this word at write time (art-io.mjs).
 */
export const DEFAULT_ART = 'sprinter-official-import:default-art';

const MAX_PATH = 1024;

/** `src` when it is a file of `module` (`modules/<module>/…`, no `..`, no query or scheme), else null. */
export function officialModulePath(src, module) {
  if (typeof src !== 'string' || src.length > MAX_PATH || !src.startsWith(`modules/${module}/`)) return null;
  // An encoded dot segment or slash (`%2e`, `%2f`, `%5c`, any case) is refused too: the URL parser would resolve it after the check.
  if (src.split(/[/\\]/).includes('..') || /[?#]/.test(src) || /%(?:2e|2f|5c)/i.test(src)) return null;
  return src;
}

const decoded = (path) => { try { return decodeURIComponent(path); } catch { return path; } };

/** Two spellings of one picture: equal after percent-decoding both (Foundry stores `%20`; a hand or an older write may hold a space). */
export const samePicture = (a, b) => typeof a === 'string' && typeof b === 'string' && decoded(a) === decoded(b);

/**
 * Each recipe entry's pictures looked up in the folder listing (`listModuleArt`): `wanted` (id to the paths of the listing),
 * `missing` (an id with a picture whose file the listing lacks: nothing is written for it) and `none` (the deliberate "no art").
 * @param {object[]} entries the `art` recipe's entries
 * @param {Map<string, Map<string, string>>} listing `<module>/<dir>` to file hash to path
 * @returns {{ wanted: Map<string, { img?: string, token?: string }>, missing: Set<string>, none: Set<string> }}
 */
export function resolveArt(entries, listing) {
  const wanted = new Map();
  const missing = new Set();
  const none = new Set();
  for (const entry of entries ?? []) {
    if (entry.none) { none.add(entry.id); continue; }
    const paths = {};
    let absent = false;
    for (const field of ['img', 'token']) {
      const pic = entry[field];
      if (!pic) continue;
      const path = listing?.get(`${entry.module}/${pic.dir}`)?.get(pic.file);
      if (path) paths[field] = path; else absent = true;
    }
    if (absent) missing.add(entry.id); else wanted.set(entry.id, paths);
  }
  return { wanted, missing, none };
}

/**
 * What one field of one target takes. `current`/`recorded`: the picture now, and the one this importer recorded.
 * @returns {'set'|'same'|'kept'}
 */
function fieldVerdict(current, recorded, wanted) {
  if (samePicture(current, wanted)) return 'same';
  return isDefaultPicture(current) || samePicture(recorded, current) ? 'set' : 'kept';
}

/**
 * What a target (a document or a world copy) takes.
 * @param {{ img?: string, token?: string }} now the pictures it holds
 * @param {{ img?: string, token?: string }} recorded what the flag says this importer set
 * @param {{ img?: string, token?: string }} wanted the official paths (a field is absent when there is none)
 * @returns {{ set: { img?: string, token?: string }, kept: number }}
 */
export function decideTarget(now, recorded, wanted) {
  const set = {};
  let kept = 0;
  for (const field of ['img', 'token']) {
    if (!wanted[field]) continue;
    const verdict = fieldVerdict(now?.[field], recorded?.[field], wanted[field]);
    if (verdict === 'set') set[field] = wanted[field];
    else if (verdict === 'kept') kept += 1;
  }
  return { set, kept };
}

/** The update data of a document or world copy: the pictures and the record of what was set. */
export function artUpdate(set) {
  const out = {};
  if (set.img) { out.img = set.img; out[importerFlagPath(`${ART_FLAG}.img`)] = set.img; }
  if (set.token) { out['prototypeToken.texture.src'] = set.token; out[importerFlagPath(`${ART_FLAG}.token`)] = set.token; }
  return out;
}

/**
 * What a `none` entry takes back from one target: a field whose picture is still the one this importer recorded goes back to the
 * default; one the GM changed is kept; a field with no record, or already default, is left alone.
 * @returns {{ drop: { img?: boolean, token?: boolean }, kept: number }}
 */
export function withdrawTarget(now, recorded, actor) {
  const drop = {};
  let kept = 0;
  for (const field of actor ? ['img', 'token'] : ['img']) {
    const was = recorded?.[field];
    if (typeof was !== 'string' || isDefaultPicture(now?.[field])) continue;
    if (samePicture(was, now?.[field])) drop[field] = true; else kept += 1;
  }
  return { drop, kept };
}

/** The update of a withdrawal: the default picture where the record was held, and the whole record removed (Foundry's `-=` form, as `convertOldFlags`). */
export function withdrawUpdate(drop) {
  const out = {};
  if (drop.img) out.img = DEFAULT_ART;
  if (drop.token) out['prototypeToken.texture.src'] = DEFAULT_ART;
  out[importerFlagPath(`-=${ART_FLAG}`)] = null;
  return out;
}

const hasSet = (set) => !!(set.img || set.token);
const hasDrop = (drop) => !!(drop?.img || drop?.token);

/**
 * The plan: one row per entry of a kind that can carry art.
 * `world(kind, id)` describes our document in the world, or null: `{ img, token, recorded, copies: [{ ref, img, token, recorded,
 * tokens: [{ ref, scene, src }] }] }` (`copies`: world actors made from it; `ref`: opaque to this module, handed back to the io).
 * `wanted`, `missing` and `none` are `resolveArt`'s; `entries` are the recipe's (they say each id's kind and module).
 * @param {{ entries: object[], wanted: Map<string, object>, missing?: Set<string>, none?: Set<string>, world: (kind: string, id: string) => object|null }} args
 * @returns {object[]} `{ id, kind, module, state, wanted, set, withdraw, copies: [{ ref, set, withdraw, tokens: [{ ref, scene, src }] }], kept }`
 */
export function planOfficialArt({ entries, wanted: wantedById, missing = new Set(), none = new Set(), world }) {
  const rows = [];
  for (const entry of entries ?? []) {
    const def = ART_KINDS[entry?.kind];
    if (!def || !(wantedById.has(entry.id) || missing.has(entry.id) || none.has(entry.id))) continue;
    const row = { id: entry.id, kind: entry.kind, module: entry.module, state: 'no-art', wanted: {}, set: {}, withdraw: {}, copies: [], kept: 0 };
    const ours = world(entry.kind, entry.id);
    if (!ours) { rows.push({ ...row, state: 'no-doc' }); continue; }
    if (none.has(entry.id)) { rows.push(planWithdrawal(row, def, ours)); continue; }
    if (missing.has(entry.id)) { rows.push({ ...row, state: 'missing-art' }); continue; }
    const wanted = { ...wantedById.get(entry.id) };
    if (def.actor === false) delete wanted.token;
    row.wanted = wanted;
    const doc = decideTarget(ours, ours.recorded, wanted);
    let kept = doc.kept;
    const copies = [];
    for (const copy of def.actor ? ours.copies ?? [] : []) {
      const own = decideTarget(copy, copy.recorded, wanted);
      kept += own.kept;
      const tokens = wanted.token
        ? (copy.tokens ?? []).filter((t) => decideTarget({ token: t.src }, copy.recorded, { token: wanted.token }).set.token).map((t) => ({ ref: t.ref, scene: t.scene, src: wanted.token }))
        : [];
      if (hasSet(own.set) || tokens.length) copies.push({ ref: copy.ref, set: own.set, withdraw: {}, tokens });
    }
    const ready = hasSet(doc.set) || copies.length > 0;
    rows.push({ ...row, state: ready ? 'ready' : kept ? 'kept' : 'current', set: doc.set, copies, kept });
  }
  return rows;
}

/** A `none` entry's row: what this importer set goes back to the default, on the document, its world copies and their placed tokens. */
function planWithdrawal(row, def, ours) {
  const doc = withdrawTarget(ours, ours.recorded, def.actor);
  let kept = doc.kept;
  const copies = [];
  for (const copy of def.actor ? ours.copies ?? [] : []) {
    const own = withdrawTarget(copy, copy.recorded, true);
    kept += own.kept;
    const tokens = (copy.tokens ?? []).filter((t) => samePicture(copy.recorded?.token, t.src)).map((t) => ({ ref: t.ref, scene: t.scene, src: DEFAULT_ART }));
    if (hasDrop(own.drop) || tokens.length) copies.push({ ref: copy.ref, set: {}, withdraw: own.drop, tokens });
  }
  const pending = hasDrop(doc.drop) || copies.length > 0;
  return { ...row, state: pending ? 'withdraw' : kept ? 'kept' : 'no-art', withdraw: doc.drop, copies, kept };
}

/**
 * The window's counts: a row per kind with the count of each state, and the totals of world actors and placed tokens a write touches.
 * @returns {{ kinds: object[], copies: number, tokens: number, writable: boolean }}
 */
export function artSummary(plan) {
  const byKind = new Map();
  let copies = 0;
  let tokens = 0;
  for (const row of plan) {
    const k = byKind.get(row.kind) ?? { kind: row.kind, total: 0, states: {} };
    k.total += 1;
    k.states[row.state] = (k.states[row.state] ?? 0) + 1;
    byKind.set(row.kind, k);
    if (['ready', 'written', 'withdraw', 'withdrawn'].includes(row.state)) {
      copies += row.copies.length;
      tokens += row.copies.reduce((n, c) => n + c.tokens.length, 0);
    }
  }
  const kinds = [...byKind.values()].map((k) => ({
    kind: k.kind, total: k.total,
    cells: Object.entries(ART_STATES).filter(([s]) => k.states[s]).map(([s, label]) => ({ state: s, label, n: k.states[s] })),
  }));
  return { kinds, copies, tokens, writable: plan.some((r) => r.state === 'ready' || r.state === 'withdraw') };
}

/**
 * Write the plan through `io`: `updateDocument(kind, id, update)`, `updateCopy(ref, update)`, `updateTokens(scene, updates)` where
 * an update of a token is `{ ref, src }`. Each target is tried on its own; one failure is counted and the rest go on.
 * @returns {Promise<{ rows: object[], documents: number, copies: number, tokens: number, failed: number }>}
 */
export async function writeOfficialArt(plan, io) {
  const total = { documents: 0, copies: 0, tokens: 0, failed: 0 };
  const attempt = async (fn, key, n = 1) => {
    try { await fn(); total[key] += n; return true; } catch (err) { console.warn('Sprinter Module Transfer | Art not written:', err); total.failed += n; return false; }
  };
  const rows = [];
  for (const row of plan) {
    if (row.state !== 'ready' && row.state !== 'withdraw') { rows.push(row); continue; }
    const before = total.failed;
    if (hasSet(row.set)) await attempt(() => io.updateDocument(row.kind, row.id, artUpdate(row.set)), 'documents');
    if (hasDrop(row.withdraw)) await attempt(() => io.updateDocument(row.kind, row.id, withdrawUpdate(row.withdraw)), 'documents');
    for (const copy of row.copies) {
      if (hasSet(copy.set)) await attempt(() => io.updateCopy(copy.ref, artUpdate(copy.set)), 'copies');
      if (hasDrop(copy.withdraw)) await attempt(() => io.updateCopy(copy.ref, withdrawUpdate(copy.withdraw)), 'copies');
      const byScene = new Map();
      for (const t of copy.tokens) byScene.set(t.scene, [...(byScene.get(t.scene) ?? []), { ref: t.ref, src: t.src }]);
      for (const [scene, updates] of byScene) await attempt(() => io.updateTokens(scene, updates), 'tokens', updates.length);
    }
    rows.push({ ...row, state: total.failed > before ? 'failed' : row.state === 'withdraw' ? 'withdrawn' : 'written' });
  }
  return { rows, ...total };
}
