/**
 * src/data/item-setup/registry.mjs
 * The item setup modal's kinds. Each kind registers itself from its own file under `kinds/` (as rule files call
 * `registerItemRule` and row kinds call `registerRowKind`), so a step that changes one kind's questions touches only that
 * kind's file. A kind is data: `{ id, icon, group?, order, library?, createType?, studio?, fields?, start?, toSpec?, seed?, listed? }`
 * (`seed`: a partial item the kind starts from, under the caller's own; `group`: one of `SETUP_KIND_GROUPS`, else `other`; `order`:
 * its place inside its group; `library`: the name of the library window that lists what the kind makes (`items`, `spells`, ...), else none; `listed({ actor })`: whether the grouped picker shows it). Pure.
 */

/** Where a kind with no `order` sorts: after every numbered one. */
const LAST = Number.MAX_SAFE_INTEGER;

/** The picker's groups, in display order. A kind names one in `group`; any other value is filed under the last. */
export const SETUP_KIND_GROUPS = Object.freeze(['equipment', 'loot', 'abilities', 'effects', 'identity', 'backers', 'rewards', 'other']);

/** @type {Map<string, object>} */
const KINDS = new Map();

/**
 * Add or replace a kind. A def with no id or icon, or a studio kind that also has fields, is refused (a studio asks nothing).
 * @param {{ id: string, icon: string, group?: string, library?: string, listed?: (context: { actor: object|null }) => boolean, order?: number, createType?: string, studio?: string, fields?: ReadonlyArray<object>, start?: Function, toSpec?: Function, seed?: object }} def
 * @throws {Error}
 */
export function registerSetupKind(def) {
  if (typeof def?.id !== 'string' || !def.id.trim()) throw new Error('registerSetupKind: a kind needs an id');
  if (typeof def.icon !== 'string' || !def.icon.trim()) throw new Error(`registerSetupKind: kind "${def.id}" needs an icon`);
  if (def.studio && Array.isArray(def.fields) && def.fields.length) {
    throw new Error(`registerSetupKind: kind "${def.id}" has a studio, so it asks no fields`);
  }
  if (def.listed !== undefined && typeof def.listed !== 'function') throw new Error(`registerSetupKind: kind "${def.id}" has a "listed" that is not a function`);
  const group = SETUP_KIND_GROUPS.includes(def.group) ? def.group : SETUP_KIND_GROUPS.at(-1);
  const { library, ...rest } = def;
  KINDS.set(def.id, Object.freeze({ ...rest, ...(typeof library === 'string' && library.trim() ? { library: library.trim() } : {}), group, order: Number.isFinite(def.order) ? def.order : LAST }));
}

/** @param {string} id @returns {object|null} the registered def */
export function setupKindDef(id) {
  return KINDS.get(id) ?? null;
}

/** @returns {object[]} every registered kind, sorted by its group's place in `SETUP_KIND_GROUPS`, then `order` */
export function registeredSetupKinds() {
  return [...KINDS.values()].sort((a, b) => SETUP_KIND_GROUPS.indexOf(a.group) - SETUP_KIND_GROUPS.indexOf(b.group) || a.order - b.order);
}
