/**
 * src/utils/hub/rows.mjs
 * Pure row edits of a hub page's lists (10.78b1): add, remove, move and set one field, each returning the whole top-level
 * array to write (`{ key, value }`), so a sheet action is one `page.update` and the other rows keep their ids. A list is
 * named by a path: a root (`quarters`, `stages`, `scenes`, `mobs.rows`, `npcs`, `bosses`, `items`, `traps`, `scenarios`) and, for a
 * list inside a row, `.<index>.<list>` (`bosses.1.clues`, `scenarios.0.groups`). Nothing here reads a document.
 */
import { ID_PREFIX } from '../../data/builders/hub-payload.mjs';
import { HUB_ITEM_ROLES, SCENARIO_SIDES } from '../../data/hub/states.mjs';
import { getPath, setPath } from '../set-path.mjs';

/** The lists a path may start with, and the lists that may sit inside one of their rows. */
const ROOTS = Object.freeze(['quarters', 'stages', 'scenes', 'mobs.rows', 'npcs', 'bosses', 'items', 'traps', 'scenarios']);
const CHILDREN = Object.freeze({ bosses: ['clues'], scenarios: ['groups'] });

/** The id prefix of the rows of a list, by its last segment (`mobs.rows` rows are `m1`...). */
const prefixOf = (list) => ID_PREFIX[list === 'rows' ? 'mobs' : list];

/** The blank row a list starts a new row as (every other field is the model's initial). */
const BLANKS = Object.freeze({
  quarters: () => ({ name: '', note: '', done: false }),
  stages: () => ({ name: '', note: '', done: false }),
  scenes: () => ({ uuid: '', name: '', note: '', quarter: '', stage: '' }),
  rows: () => ({ uuid: '', approach: '', sway: { check: '', difficulty: null } }),
  npcs: () => ({
    uuid: '', name: '', wants: '', offers: '', note: '', quarter: '', stage: '',
    help: { check: '', difficulty: null }, boon: { buff: '' }, status: 'unmet'
  }),
  bosses: () => ({ uuid: '', name: '', note: '', quarter: '', stage: '', wants: '', defeated: false, clues: [] }),
  clues: () => ({ text: '' }),
  items: () => ({ uuid: '', name: '', note: '', quarter: '', stage: '', role: HUB_ITEM_ROLES[0] }),
  traps: () => ({ uuid: '', name: '', note: '', quarter: '', stage: '' }),
  scenarios: () => ({
    name: '', text: '', quarter: '', stage: '', scene: '', band: '', boss: false, startCombat: false, hidden: false,
    side: SCENARIO_SIDES[0], groups: []
  }),
  groups: () => ({ uuid: '', roster: false, count: '', band: '', side: '', zone: '', entry: '', fixed: false })
});

const clone = (value) => JSON.parse(JSON.stringify(value ?? null));

/**
 * Where a list path points: the top-level system key to write, the path inside it, and the list's own name.
 * @param {string} path
 * @returns {{ key: string, inner: string[], list: string }|null} null for a path that names no list of a hub
 */
function parseListPath(path) {
  const text = String(path ?? '');
  const root = ROOTS.find((r) => text === r || text.startsWith(`${r}.`));
  if (!root) return null;
  const rest = text.slice(root.length).split('.').filter(Boolean);
  const top = root.split('.').at(-1);
  // `<index>.<child>` pairs; a child must be one the parent row may hold.
  let parent = root === 'mobs.rows' ? 'rows' : root;
  if (rest.length % 2 !== 0) return null;
  for (let i = 0; i < rest.length; i += 2) {
    if (!/^\d+$/.test(rest[i]) || !(CHILDREN[parent] ?? []).includes(rest[i + 1])) return null;
    parent = rest[i + 1];
  }
  return { key: root, inner: rest, list: rest.length ? rest.at(-1) : top };
}

/** The next unused id of a list: its prefix and the first number not taken by a sibling (`n1`, `n2`...). */
function nextRowId(rows, prefix) {
  const taken = new Set((Array.isArray(rows) ? rows : []).map((r) => String(r?.id ?? '')));
  let n = (Array.isArray(rows) ? rows.length : 0) + 1;
  while (taken.has(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
}

/** The row array at a path inside a hub's `system`, or [] when the path is not a list or a step is missing. */
export function listAt(system, path) {
  return parsed(system, path)?.rows ?? [];
}

/** Resolve a path against a clone of the stored top-level array: `{ top (clone), rows (live in the clone), parse }`. */
function parsed(system, path) {
  const parse = parseListPath(path);
  if (!parse) return null;
  const topValue = getPath(system, parse.key);
  const top = Array.isArray(topValue) ? clone(topValue) : [];
  let rows = top;
  for (let i = 0; i < parse.inner.length; i += 2) {
    const row = rows[Number(parse.inner[i])];
    if (!row || typeof row !== 'object') return null;
    if (!Array.isArray(row[parse.inner[i + 1]])) row[parse.inner[i + 1]] = [];
    rows = row[parse.inner[i + 1]];
  }
  return { parse, top, rows };
}

/** Run an edit on the list at `path`; returns `{ key, value }` (the whole top-level array) or null when nothing changes. */
function edit(system, path, change) {
  const found = parsed(system, path);
  if (!found) return null;
  if (change(found.rows, found.parse) === false) return null;
  return { key: found.parse.key, value: found.top };
}

/**
 * Add a blank row at the end of a list (`extra` overrides its fields; an `id` of its own is kept).
 * @returns {{ key: string, value: object[], id: string }|null}
 */
export function addListRow(system, path, extra = {}) {
  let id = '';
  const out = edit(system, path, (rows, parse) => {
    id = String(extra.id ?? '') || nextRowId(rows, prefixOf(parse.list));
    rows.push({ ...BLANKS[parse.list](), ...clone(extra), id });
  });
  return out && { ...out, id };
}

/** Remove the row with this id; the other rows keep theirs. */
export function removeListRow(system, path, rowId) {
  return edit(system, path, (rows) => {
    const index = rows.findIndex((r) => r?.id === rowId);
    if (index < 0) return false;
    rows.splice(index, 1);
    return true;
  });
}

/** Move the row with this id one place up (`-1`) or down (`1`); null when it is already at that end. */
export function moveListRow(system, path, rowId, direction) {
  return edit(system, path, (rows) => {
    const from = rows.findIndex((r) => r?.id === rowId);
    const to = from + (Number(direction) < 0 ? -1 : 1);
    if (from < 0 || to < 0 || to >= rows.length) return false;
    [rows[from], rows[to]] = [rows[to], rows[from]];
    return true;
  });
}

/** Set one field (a dotted path inside the row, `help.check`) of the row with this id; the row's other fields stay. */
export function setListRowField(system, path, rowId, field, value) {
  return edit(system, path, (rows) => {
    const row = rows.find((r) => r?.id === rowId);
    if (!row) return false;
    setPath(row, field, value);
    return true;
  });
}
