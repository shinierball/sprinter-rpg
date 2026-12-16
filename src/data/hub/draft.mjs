/**
 * src/data/hub/draft.mjs
 * The hub creator's draft (10.78b2, D13): a plain object the modal edits in memory, and the pure functions that move it.
 * `draftToSpec` turns it into the spec `buildPayload('neighborhood' | 'quest', spec)` takes. Create-only (GEMINI Principle 3):
 * nothing here reads a document, so there is no "Start from" and no hydration.
 *
 * The draft is shaped like the spec it makes (`quarters[].name`, `quest.goal`, `grind.table`), so a path is the same word
 * in the creator, the spec and the example sets. It holds both division lists; only the kind's own list is ever filled
 * (D16), and a change of kind moves what was typed from the old list into the new one.
 */
import { hubKind } from './kinds.mjs';
import { hubKey } from '../../utils/hub/key.mjs';
import { getCurrentFloor } from '../../utils/floor/current-floor.mjs';
import { setPath } from '../../utils/set-path.mjs';
import { proseText } from '../../utils/first-scalar.mjs';

const text = (value) => proseText(value);
const blankRow = () => ({ name: '' });
const named = (rows) => (Array.isArray(rows) ? rows : []).filter((row) => text(row?.name).trim());

/** `rows` with its blank rows dropped, then blank rows added to reach the kind's default count. */
function padded(rows, kind) {
  const out = named(rows).map((row) => ({ ...row, name: text(row.name) }));
  while (out.length < kind.defaultRows) out.push(blankRow());
  return out;
}

/**
 * A new draft of a kind: the current floor, the kind's list padded with blank rows, the other list empty.
 * @param {object} [seed] `{ kind, ...fields }`; a field it gives replaces the default
 * @returns {object}
 */
export function newHubDraft({ kind, ...seed } = {}) {
  const entry = hubKind(kind);
  const draft = {
    kind: entry.id, name: '', key: '', floor: getCurrentFloor(), theme: '', summary: '', pitch: '',
    quarters: [], stages: [], grind: { table: '' }, quest: { scope: '', goal: '', reward: '' },
    ...structuredClone(seed)
  };
  draft[entry.list] = padded(draft[entry.list], entry);
  return draft;
}

/**
 * Set one field by dotted path (`name`, `quest.goal`, `quarters.1.name`); mutates and returns the draft. The kind is not a
 * field: it changes only through `setDraftKind`, which keeps the typed rows.
 * @param {object} draft
 * @param {string} path
 * @param {*} value
 * @returns {object}
 */
export function setDraftField(draft, path, value) {
  if (String(path).split('.')[0] === 'kind') return draft;
  return setPath(draft, path, value);
}

/**
 * Change the draft's kind. The named rows of the old kind's list move to the new kind's (names kept, blank rows dropped), the new
 * list is padded with blank rows to its default count, and the old list is left empty. Every other typed field stays.
 * @param {object} draft
 * @param {string} kindId
 * @returns {object} the same draft
 */
export function setDraftKind(draft, kindId) {
  const from = hubKind(draft.kind);
  const to = hubKind(kindId);
  if (from.id === to.id) return draft;
  const moved = named(draft[from.list]);
  draft[from.list] = [];
  draft[to.list] = padded([...named(draft[to.list]), ...moved], to);
  draft.kind = to.id;
  return draft;
}

/**
 * The spec of a draft: the kind's own list only, with its blank rows left out; the quest block only on a quest; blank text left out.
 * The key is the typed one or, when none is typed, the one the name makes.
 * @param {object} draft
 * @returns {object}
 */
export function draftToSpec(draft) {
  const kind = hubKind(draft?.kind);
  const name = text(draft?.name).trim();
  const key = hubKey(draft?.key) || hubKey(name);
  const spec = { type: kind.id, name };
  if (key) spec.key = key;
  const floor = Math.trunc(Number(draft?.floor));
  spec.floor = Number.isFinite(floor) && floor >= 1 ? floor : getCurrentFloor();
  for (const field of ['theme', 'summary', 'pitch']) if (text(draft?.[field]).trim()) spec[field] = text(draft[field]);
  const rows = named(draft?.[kind.list]).map((row) => ({ name: text(row.name).trim() }));
  if (rows.length) spec[kind.list] = rows;
  if (text(draft?.grind?.table)) spec.grind = { table: text(draft.grind.table) };
  if (kind.id === 'quest') {
    const quest = {};
    for (const field of ['scope', 'goal', 'reward']) if (text(draft?.quest?.[field])) quest[field] = text(draft.quest[field]);
    if (Object.keys(quest).length) spec.quest = quest;
  }
  return spec;
}
