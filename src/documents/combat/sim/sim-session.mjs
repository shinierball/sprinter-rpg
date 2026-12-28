/**
 * The Combat Simulator window's document-side work (10.70g, 8.11): entries for actors the GM drops or duplicates and for the
 * picker's mob group, the fight the runner and Tune take (the matchup table is read once per set of distinct actors), and "Add to
 * combat". The window (`src/apps/combat-simulator/`) holds only the AppV2 class and its glue.
 */
import { simSnapshot, simMatchups } from './sim-snapshot.mjs';
import { defaultZone } from './sim-roster.mjs';
import { SIM_SIDES } from '../../../utils/combat-sim/sim-shape.mjs';
import { isMobSide } from '../../../utils/combat/combat-sides.mjs';
import { currentImbalance } from '../../../utils/imbalance/imbalance-setting.mjs';

/** The id of the n-th copy of a group mob, `g:<uuid>#<n>`. */
const groupEntryId = (uuid, n) => `g:${uuid}#${n}`;
/** The id of an actor the GM dropped into the window. */
export const addedEntryId = (uuid, n) => `a:${uuid}#${n}`;

/**
 * A roster entry for an actor: its snapshot, and a starting zone from its best attack (no token to measure).
 * @param {object} actor
 * @param {{ id: string, fresh?: boolean, floor?: number, side?: 'party'|'mobs' }} p
 */
export function entryOfActor(actor, { id, fresh = false, floor, side }) {
  const mine = side ?? (isMobSide({ actor }) ? SIM_SIDES.mobs : SIM_SIDES.party);
  const sim = simSnapshot(actor, { fresh, floor, id, side: mine });
  return { id, actor, token: null, side: mine, sim, zone: defaultZone(sim) };
}

/** A copy of an entry under a new id (a second mob of a kind, a duplicated crawler); copies share the actor's matchup rows. */
export const copyEntry = (entry, id) => ({ ...entry, id, sim: { ...structuredClone(entry.sim), id } });

/**
 * The mob entries of a group, `counts[uuid]` copies of each kind. One snapshot per kind is made and copied.
 * @param {Record<string, number>} counts
 * @param {Map<string, object>} actors the loaded actor of each uuid; a kind with no loaded actor adds nothing
 * @param {{ fresh?: boolean, floor?: number, snapshots?: Map<string, object> }} [opts] `snapshots` holds the first entry of each kind between calls
 */
export function groupEntries(counts, actors, { fresh = false, floor, snapshots = new Map() } = {}) {
  const out = [];
  for (const [uuid, count] of Object.entries(counts)) {
    const actor = actors.get(uuid);
    if (!actor || !(count > 0)) continue;
    if (!snapshots.has(uuid)) snapshots.set(uuid, entryOfActor(actor, { id: groupEntryId(uuid, 0), fresh, floor, side: SIM_SIDES.mobs }));
    const first = snapshots.get(uuid);
    for (let n = 0; n < count; n += 1) out.push(n === 0 ? first : copyEntry(first, groupEntryId(uuid, n)));
  }
  return out;
}

/**
 * The fight the runner takes from roster entries. The matchup table is read through the live actors; `cache` keeps it between
 * calls for the same set of distinct actors (Tune builds many fights over a few kinds).
 * @param {object[]} entries
 * @param {{ floor?: number, surprise?: 'none'|'party', cache?: Map<string, object> }} [opts]
 */
export function buildSimFight(entries, { floor, surprise = 'none', cache = new Map() } = {}) {
  const actors = entries.map((e) => e.sim);
  const keys = [...new Set(actors.map((a) => a.sourceKey))].sort();
  const at = floor ?? actors[0]?.floor ?? 1;
  // The dial moves a mob's Floor, so a matchup table read at one stage is not the table of another
  const cacheKey = `${at}|${currentImbalance().stage.id}|${keys.join(',')}`;
  if (!cache.has(cacheKey)) {
    const live = new Map(entries.map((e) => [e.sim.sourceKey, e.actor]));
    cache.set(cacheKey, simMatchups(actors, [...live.values()], { floor: at }));
  }
  return { actors, matchups: cache.get(cacheKey), zones: Object.fromEntries(entries.map((e) => [e.id, e.zone])), floor: at, surprise };
}

/** Tune may swap a kind for a neighbour up to this many places away in the pool; callers load that many pool entries around the kinds in play. */
const TUNE_REACH = 5;

/**
 * The uuids Tune may reach: the kinds in play and every pool entry within `TUNE_REACH` places of one of them.
 * @param {Array<{ uuid: string }>} pool the pool in Tune's swap order
 * @param {Iterable<string>} inPlay
 * @returns {Set<string>}
 */
export function kindsNear(pool, inPlay) {
  const at = [...inPlay].map((uuid) => pool.findIndex((p) => p.uuid === uuid));
  const near = new Set(inPlay);
  pool.forEach((e, i) => { if (at.some((j) => j >= 0 && Math.abs(j - i) <= TUNE_REACH)) near.add(e.uuid); });
  return near;
}

/**
 * Load the actors named by uuid (world actors and compendium documents). A uuid that no longer resolves is left out.
 * @param {Iterable<string>} uuids
 * @returns {Promise<Map<string, object>>}
 */
export async function loadActors(uuids) {
  const out = new Map();
  for (const uuid of new Set(uuids)) {
    const actor = await globalThis.fromUuid?.(uuid);
    if (actor) out.set(uuid, actor);
  }
  return out;
}

/** The world actor made from a compendium document (`_stats.compendiumSource` is its uuid), or null. */
const worldCopyOf = (doc) => (doc.uuid ? Array.from(globalThis.game.actors ?? []).find((a) => a?._stats?.compendiumSource === doc.uuid) ?? null : null);

/** A compendium actor imported into the world. */
async function importedCopy(doc) {
  return (await globalThis.game.actors.importFromCompendium(globalThis.game.packs.get(doc.pack), doc.id)) ?? null;
}

/**
 * The world actor of a loaded document: a world actor as it is, a compendium actor as the world copy already made from it (10.84b,
 * Question 5800 a: edits the GM made carry into the next fight), imported only when there is none (the caller imports a uuid once and keeps the result).
 * @param {object} doc an Actor, world or compendium
 * @returns {Promise<object|null>}
 */
export async function worldActorOf(doc) {
  if (!doc) return null;
  if (!doc.pack) return doc;
  return worldCopyOf(doc) ?? importedCopy(doc);
}

/**
 * "Add to combat" (D10 a): each mob kind of the group goes into the Combat `count` times. A compendium mob is imported into the
 * world first (once); a combatant takes the scene's token of the actor when there is one (hidden when the token is, as Foundry's own "toggle combat" does, or the tracker names the mob to every player), else none and the GM places it.
 * @param {object} combat
 * @param {Record<string, number>} counts
 * @returns {Promise<number>} the combatants created
 */
export async function addMobsToCombat(combat, counts) {
  const scene = globalThis.canvas?.scene ?? null;
  const rows = [];
  for (const [uuid, count] of Object.entries(counts)) {
    const doc = await globalThis.fromUuid?.(uuid);
    if (!doc || !(count > 0)) continue;
    const actor = await worldActorOf(doc);
    if (!actor) continue;
    const token = scene?.tokens?.find?.((t) => t.actorId === actor.id) ?? null;
    for (let n = 0; n < count; n += 1) rows.push({ actorId: actor.id, ...(token ? { tokenId: token.id, sceneId: scene.id, hidden: token.hidden === true } : {}) });
  }
  if (!rows.length) return 0;
  const created = await combat.createEmbeddedDocuments('Combatant', rows);
  return created?.length ?? rows.length;
}
