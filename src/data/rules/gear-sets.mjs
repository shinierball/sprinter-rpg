/**
 * Sprinter RPG - Gear Set Registry
 *
 * A gear set is named by the `set.<id>` tag its pieces carry. A definition says how many pieces make the full set and
 * which Buff the full set holds on the wearer: `{ id, label, size, buff, description }`.
 *   id: lowercase letters, digits, `-` and `_` (`GEAR_SET_ID_PATTERN`; no dot, so `set.<id>.pieces_<n>` splits cleanly)
 *   label: the set's name
 *   size: the full count, an integer from `GEAR_SET_MIN_SIZE` to `GEAR_SET_MAX_SIZE` (a picker bound; the count of worn
 *     pieces is never capped)
 *   buff: a Buff reference `resolveBuff` reads (a `system.identifier`, or an item id), '' for none
 *   description: plain text, optional
 *
 * `CONFIG.COG.gearSets` is the registered table (a module registers through `ContentRegistry.registerGearSet`). A world
 * keeps its own sets in the `gearSets` setting (each entry a definition plus `editedBy`, a user id); a world entry with
 * the id of a registered set replaces it. Pure module: reads the setting in a `try`, imports nothing above it.
 */
import { SYSTEM_ID } from '../../constants.mjs';
import { GEAR_SET_ID_PATTERN } from '../tag-vocabulary.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';

export const GEAR_SETS_SETTING = 'gearSets';
export const GEAR_SET_MIN_SIZE = 2;
export const GEAR_SET_MAX_SIZE = 12;

/** The registered gear sets keyed by id; `CONFIG.COG.gearSets` is this object. */
export const GEAR_SETS = {};

/** The registry in use: the one on `CONFIG.COG.gearSets` when set, else the module's own. */
function liveRegistry() {
  return globalThis.CONFIG?.COG?.gearSets ?? GEAR_SETS;
}

/** Why a definition is not a gear set, or '' when it is valid. */
export function gearSetDefProblem(def) {
  if (!def || typeof def !== 'object') return 'the definition is not an object';
  if (typeof def.id !== 'string' || !GEAR_SET_ID_PATTERN.test(def.id)) return 'the id is not a valid gear set id';
  if (typeof def.label !== 'string' || !def.label.trim()) return 'a label is required';
  const size = Number(def.size);
  if (!Number.isInteger(size) || size < GEAR_SET_MIN_SIZE || size > GEAR_SET_MAX_SIZE) {
    return `size must be a whole number from ${GEAR_SET_MIN_SIZE} to ${GEAR_SET_MAX_SIZE}`;
  }
  return '';
}

/** A valid definition in its stored shape. */
export function normalizeGearSetDef(def) {
  const text = (v) => { const s = firstScalar(v, ''); return typeof s === 'string' ? s.trim() : ''; };
  return {
    id: def.id,
    label: def.label.trim(),
    size: Number(def.size),
    buff: text(def.buff),
    description: typeof def.description === 'string' ? def.description : ''
  };
}

/**
 * Register (or replace) a gear set. A bad definition is refused with a warning.
 * @param {object} def see the module header
 * @returns {boolean} whether the set was registered
 */
export function registerGearSet(def) {
  const problem = gearSetDefProblem(def);
  if (problem) {
    console.warn(`Sprinter RPG | registerGearSet refused "${def?.id}": ${problem}.`);
    return false;
  }
  liveRegistry()[def.id] = normalizeGearSetDef(def);
  return true;
}

/** The world's own sets (the `gearSets` setting); an entry that is not a valid definition is dropped. */
export function worldGearSets() {
  let saved;
  try { saved = globalThis.game?.settings?.get?.(SYSTEM_ID, GEAR_SETS_SETTING) ?? []; } catch { saved = []; }
  if (!Array.isArray(saved)) return [];
  const out = [];
  for (const entry of saved) {
    if (gearSetDefProblem(entry)) continue;
    const editedBy = typeof entry.editedBy === 'string' ? entry.editedBy : '';
    out.push({ ...normalizeGearSetDef(entry), editedBy });
  }
  return out;
}

/** Whether a set with this id is registered (shipped or from a module), whatever the world says about it. */
export function isRegisteredGearSet(id) {
  return typeof id === 'string' && Object.hasOwn(liveRegistry(), id);
}

/** The set with this id: the world's entry when it has one, else the registered one; undefined when neither. */
export function gearSetDefinition(id) {
  if (typeof id !== 'string' || !id) return undefined;
  const world = worldGearSets().find((s) => s.id === id);
  if (world) return world;
  return Object.hasOwn(liveRegistry(), id) ? liveRegistry()[id] : undefined;
}

/** Every set in label order, each carrying `source: 'registry' | 'world'` (a world entry replaces a registered one of its id). */
export function gearSetsInOrder() {
  const byId = new Map();
  for (const def of Object.values(liveRegistry())) byId.set(def.id, { ...def, source: 'registry' });
  for (const def of worldGearSets()) byId.set(def.id, { ...def, source: 'world' });
  return [...byId.values()].sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
}
