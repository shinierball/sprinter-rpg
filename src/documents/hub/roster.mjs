/**
 * src/documents/hub/roster.mjs
 * The documents a hub lists (10.78 6.5): its mobs (pinned rows plus whatever its tag query finds), people, bosses and items,
 * each resolved from its uuid. A uuid that no longer resolves is returned as `missing`, never thrown; a row with no uuid is a
 * name-only row (a plot item with no rules) and is not missing. Read-only.
 */
import { mobPool } from '../combat/sim/mob-pool.mjs';
import { bossTierFromTags } from '../../data/mob-creation-rules.mjs';
import { matchesTagQuery } from '../../utils/tag/tag-query.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';

/** The hub's `system` from a hub page or from the system itself. */
const systemOf = (hub) => (hub && typeof hub === 'object' ? hub.system ?? hub : {});
const rowsOf = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : []);
const tagList = (value) => (Array.isArray(value) ? value.filter((t) => typeof t === 'string' && t.trim()) : []);

/** The document a uuid names; null when it cannot be found (a dead uuid, a deleted pack). */
async function fromUuid(uuid) {
  try {
    return (await globalThis.fromUuid(uuid)) ?? null;
  } catch {
    return null;
  }
}

/** A row and the document its uuid names: `{ ...row, doc, missing }`. */
async function resolveRow(row) {
  const uuid = String(row.uuid ?? '').trim();
  if (!uuid) return { ...row, doc: null, missing: false };
  const doc = await fromUuid(uuid);
  return { ...row, doc, missing: !doc };
}

/** A pool-shaped entry of a pinned mob (the shape `mobPool` returns, from a resolved document). */
function pinnedEntry(row, doc) {
  if (!doc) return { uuid: String(row.uuid), name: '', missing: true, pinned: true, row };
  const details = doc.system?.details ?? {};
  return {
    uuid: String(doc.uuid ?? row.uuid),
    name: String(doc.name ?? ''),
    level: Number(details.level) || 0,
    designFloor: Number(details.designFloor) || 1,
    creatureType: String(details.creatureType ?? ''),
    tags: tagList(doc.system?.tags),
    source: doc.pack ? 'compendium' : 'world',
    pinned: true,
    row
  };
}

/**
 * The hub's mobs: the pinned rows first (each by its uuid), then the mobs its tag query finds that are not pinned. Bosses are
 * left out of the query's finds; a query with no terms reads no pool (D2).
 * @param {object} hub a hub page, or its `system`
 * @param {{ floor?: number }} [options] the floor whose mobs are offered (the current floor)
 * @returns {Promise<Array<object>>} pool entries with `pinned`, and `missing` + `row` on a pinned one
 */
export async function hubMobs(hub, { floor = getCurrentFloor() } = {}) {
  const mobs = systemOf(hub).mobs ?? {};
  const out = [];
  const seen = new Set();
  for (const row of rowsOf(mobs.rows)) {
    const uuid = String(row.uuid ?? '').trim();
    if (!uuid || seen.has(uuid)) continue;
    seen.add(uuid);
    out.push(pinnedEntry(row, await fromUuid(uuid)));
  }
  const query = { all: tagList(mobs.query?.all), any: tagList(mobs.query?.any), none: tagList(mobs.query?.none) };
  if (!query.all.length && !query.any.length && !query.none.length) return out;
  for (const entry of await mobPool({ floor, tagsAll: query.all, tagsAny: query.any, bosses: false })) {
    if (seen.has(entry.uuid) || !matchesTagQuery(entry.tags, query)) continue;
    seen.add(entry.uuid);
    out.push({ ...entry, pinned: false });
  }
  return out;
}

/** An NPC row's shown name: the linked actor's, else the row's own (the page view's rule). */
export async function npcNameOf(row) {
  const uuid = String(row?.uuid ?? '').trim();
  let doc = null;
  try { doc = uuid ? await globalThis.fromUuid?.(uuid) : null; } catch { /* a dead uuid: the row's own name */ }
  return String(doc?.name || row?.name || '');
}

/** @param {object} hub a hub page, or its `system` @returns {Promise<Array<object>>} each row with `doc` and `missing` */
export async function hubPeople(hub) {
  return Promise.all(rowsOf(systemOf(hub).npcs).map(resolveRow));
}

/** @param {object} hub a hub page, or its `system` @returns {Promise<Array<object>>} each row with `doc`, `missing` and `tier` (the boss tier id of the actor's tags, 'none' for a name-only row) */
export async function hubBosses(hub) {
  const rows = await Promise.all(rowsOf(systemOf(hub).bosses).map(resolveRow));
  return rows.map((row) => ({ ...row, tier: bossTierFromTags(row.doc?.system?.tags) }));
}

/** @param {object} hub a hub page, or its `system` @returns {Promise<Array<object>>} each row with `doc` and `missing` */
export async function hubItems(hub) {
  return Promise.all(rowsOf(systemOf(hub).items).map(resolveRow));
}

/** @param {object} hub a hub page, or its `system` @returns {Promise<Array<object>>} each row with `doc` and `missing` */
export async function hubTraps(hub) {
  return Promise.all(rowsOf(systemOf(hub).traps).map(resolveRow));
}
