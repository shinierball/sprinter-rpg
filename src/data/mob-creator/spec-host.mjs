/**
 * The mob Workbench's draft host: the `system` view of a `MobDraft` and its routed `update` (10.62 D4). A part reads the spec as
 * `system` and writes dotted paths (`system.level`, `system.attacks.0.die`, a whole `system.attacks`); each write goes through the
 * `MobDraft` setter that owns the path, so the creator's coercions, the boss tier's stat move and the Skills that follow the
 * Floor stay the one rule. Anything the draft has no setter for is refused and listed, never applied. Pure: no document.
 */
import { DEFAULT_MOB_NAME } from './draft.mjs';

/** The row lists a whole-list write replaces (the elements the new list shares with the old by reference are kept as they are). */
const ROW_LISTS = Object.freeze(['attacks', 'traits', 'loot']);
/** The lists of ids a whole-list write replaces. */
const ID_LISTS = Object.freeze(['nature', 'tags']);

const ROW_PATH = /^system\.(attacks|traits|loot)\.(\d+)\.(.+)$/;
const ITEM_PATH = /^system\.items\.(\d+)\.system\.(rank|quantity)$/;
/** A reaction trait's controls sit under `reactions.0` in the stored row and are keyed bare in the draft's setter. */
const REACTION_PREFIX = 'reactions.0.';

export class MobSpecHost {
  /**
   * @param {import('./draft.mjs').MobDraft} draft
   * @param {{ onChange?: Function|null }} [options] `onChange` runs once after an update that applied something (the window draws)
   */
  constructor(draft, { onChange = null } = {}) {
    this.draft = draft;
    this._onChange = onChange;
  }

  /** The live spec, read by parts and the pure layer as `system`. */
  get system() {
    return this.draft.spec;
  }

  /** The typed name: '' until one is typed (the draft's default name counts as untyped). */
  get name() {
    const name = String(this.draft.spec.name ?? '');
    return name === DEFAULT_MOB_NAME ? '' : name;
  }

  /** A copy of the spec for the GM's data view, with a `name` only when one was typed. */
  toSpec() {
    const spec = structuredClone(this.draft.spec);
    if (!this.name.trim()) delete spec.name;
    return spec;
  }

  /**
   * Take a suggested name as the mob's name, when none was typed (the mode switch hands it over, 10.62 D6).
   * @param {string} suggestion
   * @returns {boolean} whether the name changed
   */
  adoptSuggestion(suggestion) {
    const next = String(suggestion ?? '').trim();
    if (!next || this.name.trim()) return false;
    this.draft.spec.name = next;
    return true;
  }

  /**
   * Apply changes: dotted paths (`name`, `system.level`) or a nested `system` object (flattened one level).
   * @param {object} changes
   * @returns {Promise<{ applied: string[], refused: string[], skipped: { name: string, reason: string }[] }>} `refused`: the keys no setter
   *   took; `skipped`: whole-list elements the draft turned away (a duplicate, an item type a mob cannot hold)
   */
  async update(changes = {}) {
    const applied = [];
    const refused = [];
    const skipped = [];
    for (const [key, value] of Object.entries(flatten(changes))) {
      const result = this.#apply(key, value, skipped);
      (result ? applied : refused).push(key);
    }
    if (applied.length) await this._onChange?.(this);
    return { applied, refused, skipped };
  }

  #apply(key, value, skipped) {
    const { draft } = this;
    if (key === 'name') {
      const typed = String(value ?? '');
      draft.spec.name = typed.trim() ? typed : DEFAULT_MOB_NAME;
      return true;
    }
    if (!key.startsWith('system.')) return false;
    const path = key.slice('system.'.length);
    if (ROW_LISTS.some((list) => path === list)) return replaceList(draft.spec, path, value);
    if (ID_LISTS.includes(path)) return replaceList(draft.spec, path, Array.isArray(value) ? value.map(String) : value);
    if (path === 'items') return this.#replaceItems(value, skipped);
    const row = ROW_PATH.exec(key);
    if (row) {
      const [, list, index, rest] = row;
      if (list === 'attacks') return draft.setAttack(index, rest, value);
      if (list === 'loot') return draft.setLoot(index, rest, value);
      return draft.setTrait(index, rest.startsWith(REACTION_PREFIX) ? rest.slice(REACTION_PREFIX.length) : rest, value);
    }
    const item = ITEM_PATH.exec(key);
    if (item) return item[2] === 'rank' ? draft.setItemRank(item[1], value) : draft.setItemQuantity(item[1], value);
    return path !== 'name' && draft.set(path, value);
  }

  /**
   * A whole `system.items` list: each old element missing from the new list (by reference) is removed (a Skill a weapon brought
   * goes with it), each element new to the list is added as a pick (a Skill starts at the draft's Rank and follows it).
   */
  #replaceItems(next, skipped) {
    if (!Array.isArray(next)) return false;
    const { draft } = this;
    const old = [...draft.spec.items];
    const keep = new Set(next);
    for (const element of old) {
      if (keep.has(element)) continue;
      const at = draft.spec.items.indexOf(element);
      if (at >= 0) draft.removeItem(at);
    }
    const known = new Set(old);
    for (const element of next) {
      if (known.has(element)) continue;
      const result = draft.addPicked(element);
      if (!result.added) skipped.push({ name: String(element?.name ?? ''), reason: result.reason });
    }
    return true;
  }
}

/** Replace a list of the spec; anything that is not an array is refused. */
function replaceList(spec, key, value) {
  if (!Array.isArray(value)) return false;
  spec[key] = [...value];
  return true;
}

/** `{ system: { a: 1 } }` into `{ 'system.a': 1 }` (one level); dotted keys pass as they are. */
function flatten(changes) {
  const out = {};
  for (const [key, value] of Object.entries(changes ?? {})) {
    if (key === 'system' && value && typeof value === 'object' && !Array.isArray(value)) {
      for (const [inner, v] of Object.entries(value)) out[`system.${inner}`] = v;
    } else out[key] = value;
  }
  return out;
}
