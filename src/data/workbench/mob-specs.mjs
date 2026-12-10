/**
 * src/data/workbench/mob-specs.mjs
 * "Start from one like it" on the mob bench (10.62 section 10, Question 5128 (b)): the rows of the pick window and the copy rule.
 * A row is one mob a draft may start from: an example mob's creator spec, or a compiled mob document (a world, compendium or
 * canon mob) that `mobSpecFromActor` reads. Pure: the window gives the entries and a player's visibility filter.
 */
import { sourceBadge } from '../../utils/content-source.mjs';
import { bossTierFromTags } from '../mob-creation-rules.mjs';
import { newAttackRow } from '../mob-creator/draft.mjs';

const isPlain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Whether `data` is a mob as the Mob Creator writes it (a creator spec): `attacks` or `abilities` as the creator holds them and no
 * `system`. A compiled mob document is never one (Principle 3: it goes through `mobSpecFromActor`, a lossy copy).
 * @param {*} data
 * @returns {boolean}
 */
export function isMobCreatorSpec(data) {
  return data?.type === 'mob' && !isPlain(data.system) && (Array.isArray(data.attacks) || isPlain(data.abilities));
}

/**
 * Whether `data` is a compiled mob document (creation data with a `system`).
 * @param {*} data
 * @returns {boolean}
 */
export function isMobDocument(data) {
  return data?.type === 'mob' && isPlain(data.system);
}

/** The Level, Floor and boss tier a row shows, from either shape ('' for a regular mob). */
function summaryOf(entry) {
  if (isMobDocument(entry)) {
    const details = entry.system.details ?? {};
    const tier = bossTierFromTags(entry.system.tags);
    return { level: Number(details.level) || 1, floor: Number(details.designFloor) || 1, boss: tier === 'none' ? '' : tier };
  }
  const tier = String(entry.bossTier ?? 'none');
  return { level: Number(entry.level) || 1, floor: Number(entry.designFloor) || 1, boss: tier === 'none' ? '' : tier };
}

/**
 * One row per mob in `entries`, in their order: creator specs (an example set's mobs) and compiled mob documents. A mob with no name
 * is left out (the redacted canon before an import); so is one the `visible` filter turns away.
 * @param {object[]} entries
 * @param {{ visible?: (entry: object) => boolean }} [options] a player's filter; default every entry
 * @returns {{ id: string, name: string, img: string, level: number, floor: number, boss: string, sourceBadge: object|null, data: object }[]}
 *   `data` is a clone of the entry: the thing a pick hands on
 */
export function mobSpecRows(entries, { visible } = {}) {
  const rows = [];
  Array.from(Array.isArray(entries) ? entries : []).forEach((entry, index) => {
    if (!isMobCreatorSpec(entry) && !isMobDocument(entry)) return;
    const name = String(entry.name ?? '').trim();
    if (!name || (visible && !visible(entry))) return;
    rows.push({
      id: String(entry._id ?? entry.id ?? `row${index}`),
      name,
      img: String(entry.img ?? ''),
      ...summaryOf(entry),
      sourceBadge: sourceBadge(entry),
      data: structuredClone(entry)
    });
  });
  return rows;
}

/** The keys a copy leaves out: the source document's id, its type word and its flags (the source stamp). */
const COPY_DROPS = Object.freeze(['_id', 'type', 'flags']);

/**
 * The starting values of a new `MobDraft` copied from a creator spec: a clone without `_id`, `type` and flags (the source stamp), each
 * attack row laid over the creator's blank attack so the cards find every field. The copy keeps the spec's name; the window names it.
 * @param {object} spec a creator spec (`isMobCreatorSpec`)
 * @returns {object} options for `new MobDraft(...)`
 */
export function copyOfCreatorSpec(spec) {
  const options = structuredClone(spec);
  for (const key of COPY_DROPS) delete options[key];
  if (Array.isArray(options.attacks)) options.attacks = options.attacks.map((row) => overlay(newAttackRow(), row));
  return options;
}

/** `base` with `over` laid on it: objects merge key by key, anything else (a list, a scalar) replaces. */
function overlay(base, over) {
  if (!isPlain(over)) return base;
  const out = { ...base };
  for (const [key, value] of Object.entries(over)) out[key] = isPlain(value) && isPlain(base[key]) ? overlay(base[key], value) : value;
  return out;
}
