/**
 * src/sourcery/hub-recipes.mjs
 * The hub-recipe shape (`src/content/sourcery/<book>.hubs.json`, 10.80 6.1) and a defensive reader. Nothing in the file is
 * book text: ids, hashes, page hints, integers and closed words. A malformed hub or part is dropped with one problem line.
 *
 * File: { "book", "version": 1, "hubs": [ Hub ] }
 * Hub:  { id (16 of a-z0-9: the journal `_id`, the hub key and the page id stem), kind, floor, scope, table, mobs[], bosses[],
 *         npcs[] (optional: one `dccmob` id or '' per NPC row, as many as `counts.npcs`),
 *         items[{ id, pack, role }], counts { quarters, stages, npcs, clues[] }, parts[] }
 * Part: an anchors entry (readAnchorsEntry) without id, items, more, as, fields, map, prefixFrom, plus
 *       target, stop ('heading'), before (true, summary only), after ('table', with a `{ kind: 'table', number }` anchor).
 *       `check` is `{ name?, body? }` of 16 hex characters. Parts sharing a target are one block, in recipe order.
 */
import { readAnchorsEntry } from './anchors.mjs';
import { HUB_KINDS } from '../data/hub/kinds.mjs';
import { HUB_ITEM_ROLES, QUEST_SCOPES } from '../data/hub/states.mjs';
import { firstScalar } from '../utils/first-scalar.mjs';

const HUB_ID = /^[a-z0-9]{16}$/;
const DOC_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** A canon mob's id: an NPC row links only these (10.82 D10). */
const MOB_ID = /^dccmob\d{10}$/;
const TABLE_ID = /^t-[a-z0-9]{1,24}-\d{1,4}$/;
const PACK = /^[a-z0-9-]{1,40}$/;
const CHECK = /^[0-9a-f]{16}$/;
const MAX_COUNT = 99;
const MAX_PAGE_N = 97;
const MAX_PAGE_M = 99;
const MAX_PARTS = 200;
const MAX_LINKS = 200;

const HUB_KEYS = new Set(['id', 'kind', 'floor', 'scope', 'table', 'mobs', 'bosses', 'npcs', 'items', 'counts', 'parts']);
const PART_KEYS = new Set(['anchor', 'pageHint', 'prefixHash', 'casing', 'nameEdits', 'pick', 'check', 'target', 'stop', 'before', 'after']);
const PLAIN_TARGETS = new Set(['name', 'theme', 'summary', 'epigraph', 'pitch', 'reward']);

const isRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);
const scalar = raw => { const v = firstScalar(raw); return typeof v === 'string' ? v.trim() : ''; };
const int = (raw, max, min = 0) => (Number.isInteger(raw) && raw >= min && raw <= max ? raw : null);

/** Parse a target word into `{ root, i?, n?, m?, clues? }`, or null. */
function parseHubTarget(target) {
  if (typeof target !== 'string') return null;
  if (PLAIN_TARGETS.has(target)) return { root: target };
  let m = /^(quarters|stages|npcs|bosses)\.(\d{1,2})(\.clues)?$/.exec(target);
  if (m && (!m[3] || m[1] === 'bosses')) return { root: m[1], i: Number(m[2]), clues: !!m[3] };
  m = /^pages\.(\d{1,2})(?:\.(\d{1,2}))?$/.exec(target);
  if (m) return { root: 'pages', n: Number(m[1]), ...(m[2] !== undefined ? { m: Number(m[2]) } : {}) };
  return null;
}

function readCounts(raw, bossCount) {
  const c = isRecord(raw) ? raw : {};
  const counts = { quarters: int(c.quarters ?? 0, MAX_COUNT), stages: int(c.stages ?? 0, MAX_COUNT), npcs: int(c.npcs ?? 0, MAX_COUNT) };
  if (Object.values(counts).some(v => v === null)) return null;
  const clues = c.clues === undefined ? [] : c.clues;
  if (!Array.isArray(clues)) return null;
  const list = clues.slice(0, bossCount).map(v => int(v, MAX_COUNT));
  if (list.some(v => v === null)) return null;
  while (list.length < bossCount) list.push(0);
  return { ...counts, clues: list };
}

/** One part, or `{ part: null, problem }`. `index` is its position in the raw list (the entry id's suffix). */
function readPart(hub, raw, index) {
  const at = `${hub.id}[${index}]`;
  if (!isRecord(raw)) return { problem: `${at}: part is not an object` };
  const stray = Object.keys(raw).find(k => !PART_KEYS.has(k));
  if (stray) return { problem: `${at}: part dropped, unknown key ${stray.slice(0, 24)}` };
  const target = typeof raw.target === 'string' ? raw.target : '';
  const t = parseHubTarget(target);
  if (!t) return { problem: `${at}: part dropped, unknown target` };
  const quest = hub.kind === 'quest';
  const questOnly = t.root === 'pitch' || t.root === 'reward' || t.root === 'stages';
  if ((questOnly && !quest) || (t.root === 'quarters' && quest)) {
    return { problem: `${at}: part dropped, target ${t.root} does not fit a ${hub.kind}` };
  }
  const limit = { quarters: hub.counts.quarters, stages: hub.counts.stages, npcs: hub.counts.npcs, bosses: hub.bosses.length }[t.root];
  if (limit !== undefined && t.i >= limit) return { problem: `${at}: part dropped, ${t.root} index past its count` };
  if (t.root === 'pages' && (t.n > MAX_PAGE_N || (t.m !== undefined && t.m > MAX_PAGE_M))) return { problem: `${at}: part dropped, page index out of range` };
  if (raw.stop !== undefined && raw.stop !== 'heading') return { problem: `${at}: part dropped, stop must be "heading"` };
  if (raw.before !== undefined && (raw.before !== true || t.root !== 'summary')) return { problem: `${at}: part dropped, before only fits summary` };
  if (raw.after !== undefined && raw.after !== 'table') return { problem: `${at}: part dropped, after must be "table"` };
  const tableAnchor = isRecord(raw.anchor) && raw.anchor.kind === 'table';
  if ((raw.after === 'table') !== tableAnchor) return { problem: `${at}: part dropped, after "table" and a table anchor go together` };
  if (raw.check !== undefined) {
    const ok = isRecord(raw.check) && Object.keys(raw.check).every(k => (k === 'name' || k === 'body') && CHECK.test(String(raw.check[k])));
    if (!ok) return { problem: `${at}: part dropped, malformed check` };
  }
  const { target: _t, stop, before, after, ...anchored } = raw;
  const { entry, problems } = readAnchorsEntry({ ...anchored, id: `${hub.id}-${index}` });
  if (!entry) return { problem: `${at}: part dropped, ${problems[0] ?? 'bad anchor'}` };
  return { part: { target, ...(stop ? { stop } : {}), ...(before ? { before: true } : {}), ...(after ? { after } : {}), entry }, problems: problems.map(p => `${at}: ${p}`) };
}

function readHub(raw) {
  if (!isRecord(raw)) return { problems: ['hub is not an object'] };
  const id = scalar(raw.id);
  const lead = `${id || '?'}`;
  if (!HUB_ID.test(id)) return { problems: [`${lead}: hub dropped, id must be 16 of a-z0-9`] };
  const stray = Object.keys(raw).find(k => !HUB_KEYS.has(k));
  if (stray) return { problems: [`${id}: hub dropped, unknown key ${stray.slice(0, 24)}`] };
  const kind = scalar(raw.kind);
  if (!Object.hasOwn(HUB_KINDS, kind)) return { problems: [`${id}: hub dropped, unknown kind`] };
  const floor = int(raw.floor, 999, 1);
  if (floor === null) return { problems: [`${id}: hub dropped, floor must be a whole number of 1 or more`] };
  const scope = raw.scope === undefined ? '' : scalar(raw.scope);
  if (scope && !QUEST_SCOPES.includes(scope)) return { problems: [`${id}: hub dropped, unknown quest scope`] };
  const table = raw.table === undefined ? '' : scalar(raw.table);
  if (table && !TABLE_ID.test(table)) return { problems: [`${id}: hub dropped, table is not a table recipe id`] };
  const ids = (list, allowBlank) => (Array.isArray(list) && list.length <= MAX_LINKS && list.every(v => typeof v === 'string' && ((allowBlank && v === '') || DOC_ID.test(v))) ? [...list] : null);
  const mobs = ids(raw.mobs ?? [], false);
  const bosses = ids(raw.bosses ?? [], true);
  if (!mobs || !bosses) return { problems: [`${id}: hub dropped, mobs or bosses malformed`] };
  const itemsRaw = raw.items ?? [];
  const items = Array.isArray(itemsRaw) && itemsRaw.length <= MAX_LINKS ? itemsRaw.map(it => (isRecord(it) && DOC_ID.test(String(it.id)) && PACK.test(String(it.pack)) && HUB_ITEM_ROLES.includes(it.role) && Object.keys(it).every(k => ['id', 'pack', 'role'].includes(k)) ? { id: it.id, pack: it.pack, role: it.role } : null)) : null;
  if (!items || items.includes(null)) return { problems: [`${id}: hub dropped, items malformed`] };
  const counts = readCounts(raw.counts, bosses.length);
  if (!counts) return { problems: [`${id}: hub dropped, counts malformed`] };
  if (!Array.isArray(raw.parts) || !raw.parts.length || raw.parts.length > MAX_PARTS) return { problems: [`${id}: hub dropped, parts missing or too many`] };
  const hub = { id, kind, floor, scope, table, mobs, bosses, items, counts, parts: [] };
  const problems = [];
  if (raw.npcs !== undefined) {
    const npcs = Array.isArray(raw.npcs) && raw.npcs.length === counts.npcs && raw.npcs.every(v => typeof v === 'string' && (v === '' || MOB_ID.test(v))) ? [...raw.npcs] : null;
    if (npcs) hub.npcs = npcs;
    else problems.push(`${id}: npcs list dropped, it needs one dccmob id or blank per NPC row`);
  }
  raw.parts.forEach((p, i) => {
    const r = readPart(hub, p, i);
    if (r.problem) problems.push(r.problem);
    if (r.problems) problems.push(...r.problems);
    if (r.part) hub.parts.push(r.part);
  });
  // A page sub-part needs its page.
  const pageNs = new Set(hub.parts.map(p => parseHubTarget(p.target)).filter(t => t.root === 'pages' && t.m === undefined).map(t => t.n));
  hub.parts = hub.parts.filter((p) => {
    const t = parseHubTarget(p.target);
    if (t.root === 'pages' && t.m !== undefined && !pageNs.has(t.n)) { problems.push(`${id}: part dropped, ${p.target} has no pages.${t.n}`); return false; }
    return true;
  });
  if (!hub.parts.length) return { problems: [...problems, `${id}: hub dropped, no usable part`] };
  return { hub, problems };
}

/**
 * Sanitise a hubs file. Duplicate hub ids keep the first.
 * @returns {{ book: string, hubs: object[], problems: string[] }}
 */
export function readHubsFile(raw) {
  const problems = [];
  const book = isRecord(raw) ? scalar(raw.book).slice(0, 64) : '';
  const list = isRecord(raw) && Array.isArray(raw.hubs) ? raw.hubs : [];
  if (!isRecord(raw) || !Array.isArray(raw.hubs)) problems.push('hubs file has no hubs array');
  const hubs = [];
  const seen = new Set();
  for (const r of list) {
    const res = readHub(r);
    problems.push(...res.problems);
    if (!res.hub) continue;
    if (seen.has(res.hub.id)) { problems.push(`${res.hub.id}: duplicate hub id ignored`); continue; }
    seen.add(res.hub.id);
    hubs.push(res.hub);
  }
  return { book, hubs, problems };
}
