/**
 * tools/official-import/engine/bundle.mjs
 * PLAN 17.2 (design D2). The bundle: the official packs as one plain object. Pure; imports nothing from the
 * system, because the exporter module carries this file into a world of the official system, where sprinter-rpg is not loaded.
 * `readBundle` (the importer's validating reader) lives in read-bundle.mjs.
 *
 *   { format, version, exportedAt, foundry: { generation, build }, system: { id, version }, modules: [{ id, version }],
 *     packs: { '<module id>.<pack name>': { type, docs: [ <toObject()> ] } } }
 */
import { OFFICIAL_SYSTEM_ID } from './ids.mjs';

export const BUNDLE_FORMAT = 'sprinter-official-bundle';
export const BUNDLE_VERSION = 1;
/** The document types a pack of the bundle may hold. */
export const PACK_DOCUMENT_TYPES = Object.freeze(['Scene', 'Actor', 'Item', 'JournalEntry', 'RollTable', 'ActiveEffect', 'Adventure']);
/** The actor type an Adventure keeps (the pre-generated characters); every other actor of an Adventure is the actor pack's own copy. */
export const ADVENTURE_KEPT_ACTOR_TYPE = 'pc';

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The packs an export covers: every pack of an active module whose relationships name the official system and whose own
 * `system` is that system (D1.5), so a later official module needs no code change.
 * @param {{ id: string, active: boolean, systems: string[], version?: string }[]} modules plain summaries of `game.modules`
 * @param {{ packageType: string, packageName: string, name: string, system?: string, type: string, collection: string }[]} packs plain summaries of `game.packs` metadata
 * @param {string} [systemId]
 * @returns {{ modules: { id: string, version: string }[], packs: typeof packs }}
 */
export function exportablePacks(modules, packs, systemId = OFFICIAL_SYSTEM_ID) {
  const candidates = new Set(modules.filter((m) => m.active && m.systems.includes(systemId)).map((m) => m.id));
  const chosen = packs.filter((p) => p.packageType === 'module' && candidates.has(p.packageName) && p.system === systemId && PACK_DOCUMENT_TYPES.includes(p.type));
  // Only a module that owns an exported pack is listed: a helper module of the same system (the exporter itself) owns none.
  const owners = new Set(chosen.map((p) => p.packageName));
  return {
    modules: modules.filter((m) => owners.has(m.id)).map((m) => ({ id: m.id, version: String(m.version ?? '') })),
    packs: chosen,
  };
}

/** The pack key of the bundle: `<module id>.<pack name>`. */
export const packKey = (moduleId, packName) => `${moduleId}.${packName}`;

/**
 * An Adventure reduced to what no other pack holds (D2): per scene `{ _id, walls, tokens }`, and the `pc` actors whole.
 * The Adventure's journals, items, tables and the other actors are the packs' own copies.
 */
export function reduceAdventure(adventure) {
  const scenes = (Array.isArray(adventure?.scenes) ? adventure.scenes : []).filter(isObject)
    .map((s) => ({ _id: s._id, walls: Array.isArray(s.walls) ? s.walls : [], tokens: Array.isArray(s.tokens) ? s.tokens : [] }));
  const actors = (Array.isArray(adventure?.actors) ? adventure.actors : []).filter((a) => isObject(a) && a.type === ADVENTURE_KEPT_ACTOR_TYPE);
  return { _id: adventure?._id, scenes, actors };
}

/**
 * @param {{ exportedAt: string, foundry?: { generation?: number, build?: number }, system?: { id?: string, version?: string }, modules?: { id: string, version: string }[], packs: { moduleId: string, name: string, type: string, docs: object[] }[] }} input
 * @returns {object} the bundle (D2); an Adventure pack is reduced, every other pack's documents are kept as given
 */
export function buildBundle({ exportedAt, foundry = {}, system = {}, modules = [], packs }) {
  const out = {};
  for (const pack of packs) {
    out[packKey(pack.moduleId, pack.name)] = { type: pack.type, docs: pack.type === 'Adventure' ? pack.docs.map(reduceAdventure) : pack.docs };
  }
  return {
    format: BUNDLE_FORMAT,
    version: BUNDLE_VERSION,
    exportedAt,
    foundry: { generation: foundry.generation ?? null, build: foundry.build ?? null },
    system: { id: system.id ?? OFFICIAL_SYSTEM_ID, version: system.version ?? '' },
    modules: modules.map((m) => ({ id: m.id, version: m.version })),
    packs: out,
  };
}
