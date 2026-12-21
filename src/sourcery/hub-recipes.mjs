/**
 * src/sourcery/hub-recipes.mjs
 * The hub-recipe shape (`src/content/sourcery/<book>.hubs.json`, 10.80 6.1) and a defensive reader. Nothing in the file is
 * book text: ids, hashes, page hints, integers and closed words. A malformed hub or part is dropped with one problem line.
 *
 * File: { "book", "version": 1, "hubs": [ Hub ] }
 * Hub:  { id (16 of a-z0-9: the journal `_id`, the hub key and the page id stem), kind, floor, scope, table, mobs[], bosses[],
 *         npcs[] (optional: one `dccmob` or `dccchr` id or '' per NPC row, as many as `counts.npcs`),
 *         items[{ id, pack, role }], counts { quarters, stages, npcs, clues[] }, parts[],
 *         scenarios[] (optional, 10.95k D11: canon encounters; see `readScenarios`) }
 * Part: an anchors entry (readAnchorsEntry) without id, items, more, as, fields, map, prefixFrom, plus
 *       target, stop ('heading'), before (true, summary only), after ('table', with a `{ kind: 'table', number }` anchor).
 *       `check` is `{ name?, body? }` of 16 hex characters. Parts sharing a target are one block, in recipe order.
 *       A `scenarios.<i>` target (i = the scenario's position in the recipe's list) hydrates that scenario's name and text.
 * Scenario: { tag (`<hub id>-e<n>`, n 1-99: the neutral tag; the spec row id is `s<n>`), band?, boss?, startCombat?, scene? ('v<n>'),
 *             groups[1..] }. Group: { mob ('m<n>': the n-th of the hub's `mobs`) | entry ('bosses:b<n>' | 'npcs:n<n>' | 'items:i<n>' | 'traps:r<n>'),
 *             band?, count? (a pinned count, 1-99), fixed?, side?, zone? ('z<n>') }. Ids, numbers and closed words only.
 *             A scenario naming a row the hub does not have is dropped with a problem line.
 */
import { readAnchorsEntry } from './anchors.mjs';
import { HUB_KINDS } from '../data/hub/kinds.mjs';
import { HUB_ITEM_ROLES, QUEST_SCOPES, SCENARIO_SIDES } from '../data/hub/states.mjs';
import { ADVERSARY_BAND_IDS } from '../data/rules/adversary-power.mjs';
import { ID_PREFIX } from '../data/builders/hub-payload.mjs';
import { parseScenarioEntry } from '../utils/hub/scenario-entry.mjs';
import { firstScalar } from '../utils/first-scalar.mjs';

const HUB_ID = /^[a-z0-9]{16}$/;
const DOC_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** An NPC row links a canon mob or a canon character (a printed pre-gen level, 10.96 B9: `dccchr` + block + serial). */
const NPC_REF = /^dcc(mob|chr)\d{10}$/;
const TABLE_ID = /^t-[a-z0-9]{1,24}-\d{1,4}$/;
const PACK = /^[a-z0-9-]{1,40}$/;
const CHECK = /^[0-9a-f]{16}$/;
const MAX_COUNT = 99;
const MAX_PAGE_N = 97;
const MAX_PAGE_M = 99;
const MAX_PARTS = 200;
const MAX_LINKS = 200;
const MAX_SCENARIOS = 99;
const MAX_GROUPS = 20;
const SCENARIO_KEYS = new Set(['tag', 'band', 'boss', 'startCombat', 'scene', 'groups']);
const GROUP_KEYS = new Set(['mob', 'entry', 'band', 'count', 'fixed', 'side', 'zone']);
const ZONE = /^z\d{1,2}$/;
const SCENE_ROW = new RegExp(`^${ID_PREFIX.scenes}\\d{1,2}$`);
const MOB_ROW = new RegExp(`^${ID_PREFIX.mobs}(\\d{1,3})$`);

const HUB_KEYS = new Set(['id', 'kind', 'floor', 'scope', 'table', 'mobs', 'bosses', 'npcs', 'items', 'counts', 'parts', 'scenarios']);
const PART_KEYS = new Set(['anchor', 'pageHint', 'prefixHash', 'casing', 'nameEdits', 'pick', 'check', 'target', 'stop', 'before', 'after']);
const PLAIN_TARGETS = new Set(['name', 'theme', 'summary', 'epigraph', 'pitch', 'reward']);

const isRecord = v => !!v && typeof v === 'object' && !Array.isArray(v);
const scalar = raw => { const v = firstScalar(raw); return typeof v === 'string' ? v.trim() : ''; };
const int = (raw, max, min = 0) => (Number.isInteger(raw) && raw >= min && raw <= max ? raw : null);

/** Parse a target word into `{ root, i?, n?, m?, clues? }`, or null. */
function parseHubTarget(target) {
  if (typeof target !== 'string') return null;
  if (PLAIN_TARGETS.has(target)) return { root: target };
  let m = /^(quarters|stages|npcs|bosses|scenarios)\.(\d{1,2})(\.clues)?$/.exec(target);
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
function readPart(hub, raw, index, scenarioAts = new Set()) {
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
  if (t.root === 'scenarios' && !scenarioAts.has(t.i)) return { problem: `${at}: part dropped, no scenario at that index` };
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

/** One group of a scenario: `{ group }` or `{ problem }` (the scenario is then dropped). `at` is the group's 1-based position (its id `g<at>`). */
function readGroup(hub, raw, at) {
  if (!isRecord(raw)) return { problem: 'group is not an object' };
  const stray = Object.keys(raw).find(k => !GROUP_KEYS.has(k));
  if (stray) return { problem: `unknown group key ${stray.slice(0, 24)}` };
  const mob = raw.mob === undefined ? '' : scalar(raw.mob);
  const entry = raw.entry === undefined ? '' : scalar(raw.entry);
  if (!mob === !entry) return { problem: 'a group names one of mob and entry' };
  const group = { at, mob: '', entry: '', band: '', count: null, fixed: false, side: '', zone: '' };
  if (mob) {
    const n = Number(MOB_ROW.exec(mob)?.[1]);
    if (!(n >= 1 && n <= hub.mobs.length)) return { problem: 'mob is not a row of this hub' };
    group.mob = mob;
  } else {
    const parsed = parseScenarioEntry(entry);
    const n = parsed && new RegExp(`^${ID_PREFIX[parsed.list]}(\\d{1,2})$`).exec(parsed.id)?.[1];
    const rows = parsed && { bosses: hub.bosses.length, npcs: hub.counts.npcs, items: hub.items.length, traps: MAX_COUNT }[parsed.list];
    if (!n || Number(n) < 1 || Number(n) > rows) return { problem: 'entry is not a row of this hub' };
    group.entry = entry;
  }
  const problems = [];
  if (raw.band !== undefined) {
    const band = scalar(raw.band);
    if (ADVERSARY_BAND_IDS.includes(band)) group.band = band; else problems.push('unknown band dropped');
  }
  if (raw.count !== undefined) {
    const count = int(raw.count, MAX_COUNT, 1);
    if (count === null) problems.push('count dropped, it needs a whole number from 1 to 99'); else group.count = count;
  }
  if (group.count !== null && group.band) { group.band = ''; problems.push('band dropped, a pinned count wins'); }
  if (raw.fixed !== undefined) { if (typeof raw.fixed === 'boolean') group.fixed = raw.fixed; else problems.push('fixed dropped, it must be true or false'); }
  if (raw.side !== undefined) { const side = scalar(raw.side); if (SCENARIO_SIDES.includes(side)) group.side = side; else problems.push('unknown side dropped'); }
  if (raw.zone !== undefined) { const zone = scalar(raw.zone); if (ZONE.test(zone)) group.zone = zone; else problems.push('zone dropped, it must look like z1'); }
  return { group, problems };
}

/**
 * The hub's canon scenarios (10.95k D11). Each keeps `at`, its position in the raw list (a `scenarios.<at>` part names it), and
 * `id` (`s<n>` from the tag's number, so a dropped or reordered neighbour never renumbers it).
 * @returns {{ scenarios: object[], problems: string[] }}
 */
function readScenarios(hub, raw) {
  const problems = [];
  if (!Array.isArray(raw) || raw.length > MAX_SCENARIOS) return { scenarios: [], problems: [`${hub.id}: scenarios list dropped, it must be a list of at most ${MAX_SCENARIOS}`] };
  const tagForm = new RegExp(`^${hub.id}-e(\\d{1,2})$`);
  const scenarios = [];
  raw.forEach((r, at) => {
    const lead = `${hub.id}.scenarios[${at}]`;
    if (!isRecord(r)) { problems.push(`${lead}: scenario dropped, not an object`); return; }
    const stray = Object.keys(r).find(k => !SCENARIO_KEYS.has(k));
    if (stray) { problems.push(`${lead}: scenario dropped, unknown key ${stray.slice(0, 24)}`); return; }
    const tag = scalar(r.tag);
    const n = Number(tagForm.exec(tag)?.[1]);
    if (!(n >= 1)) { problems.push(`${lead}: scenario dropped, tag must be the hub id, -e and a number`); return; }
    if (scenarios.some(s => s.tag === tag)) { problems.push(`${lead}: scenario dropped, duplicate tag`); return; }
    const scenario = { at, id: `${ID_PREFIX.scenarios}${n}`, tag, band: '', boss: r.boss === true, startCombat: r.startCombat === true, scene: '', groups: [] };
    for (const key of ['boss', 'startCombat']) if (r[key] !== undefined && typeof r[key] !== 'boolean') problems.push(`${lead}: ${key} dropped, it must be true or false`);
    if (r.band !== undefined) { const band = scalar(r.band); if (ADVERSARY_BAND_IDS.includes(band)) scenario.band = band; else problems.push(`${lead}: unknown band dropped`); }
    if (r.scene !== undefined) { const scene = scalar(r.scene); if (SCENE_ROW.test(scene)) scenario.scene = scene; else problems.push(`${lead}: scene dropped, it must look like v1`); }
    if (!Array.isArray(r.groups) || !r.groups.length || r.groups.length > MAX_GROUPS) { problems.push(`${lead}: scenario dropped, groups must be a list of 1 to ${MAX_GROUPS}`); return; }
    for (const [j, g] of r.groups.entries()) {
      const res = readGroup(hub, g, j + 1);
      if (res.problem) { problems.push(`${lead}.groups[${j}]: scenario dropped, ${res.problem}`); return; }
      scenario.groups.push(res.group);
      problems.push(...res.problems.map(p => `${lead}.groups[${j}]: ${p}`));
    }
    scenarios.push(scenario);
  });
  return { scenarios, problems };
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
    const npcs = Array.isArray(raw.npcs) && raw.npcs.length === counts.npcs && raw.npcs.every(v => typeof v === 'string' && (v === '' || NPC_REF.test(v))) ? [...raw.npcs] : null;
    if (npcs) hub.npcs = npcs;
    else problems.push(`${id}: npcs list dropped, it needs one dccmob or dccchr id, or blank, per NPC row`);
  }
  let scenarioAts = new Set();
  if (raw.scenarios !== undefined) {
    const read = readScenarios(hub, raw.scenarios);
    problems.push(...read.problems);
    hub.scenarios = read.scenarios;
    scenarioAts = new Set(read.scenarios.map(s => s.at));
  }
  raw.parts.forEach((p, i) => {
    const r = readPart(hub, p, i, scenarioAts);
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
