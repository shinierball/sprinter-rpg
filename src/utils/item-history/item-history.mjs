/**
 * The record an item carries of its owners and its uses (Determine Value, Rank 5): one item flag, `itemHistory`.
 * This module owns that word. All keys are optional; every reader goes through `itemHistoryOf`, which sanitises.
 *
 *   itemHistory = {
 *     holder: { uuid, name },                                   who holds it now (the last actor it landed on)
 *     owners: [{ uuid, name, until }],                          former owners, oldest first; until = world time it left them
 *     uses:   { count, last: [{ at, by, kind, ruleBreak? }] }   kind 'use' | 'attack'; count counts every use
 *   }
 */
import { readFlag, withFlags, flagPath } from '../flags.mjs';
import { firstScalar, proseText } from '../first-scalar.mjs';

const ITEM_HISTORY = 'itemHistory';

/** Former owners kept on one item (the book sets no number; this keeps the flag small). The newest are kept. */
const ITEM_HISTORY_OWNER_CAP = 10;
/** Recent uses kept on one item. `uses.count` still counts every use. */
const ITEM_HISTORY_USE_CAP = 10;

/** Actor types that stash or carry items without owning them: moving an item in or out names nobody. */
const NOT_OWNER_TYPES = Object.freeze(['personal_space', 'mount_vehicle']);

const USE_KINDS = Object.freeze(['use', 'attack']);

const isBag = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const num = (raw) => { const n = Number(firstScalar(raw, 0)); return Number.isFinite(n) ? n : 0; };

function cleanPerson(raw) {
  if (!isBag(raw)) return null;
  const uuid = proseText(raw.uuid);
  return uuid ? { uuid, name: proseText(raw.name) } : null;
}

function cleanOwner(raw) {
  const person = cleanPerson(raw);
  return person ? { ...person, until: num(raw.until) } : null;
}

function cleanUse(raw) {
  if (!isBag(raw)) return null;
  const kind = USE_KINDS.includes(raw.kind) ? raw.kind : 'use';
  return { at: num(raw.at), by: proseText(raw.by), kind, ...(raw.ruleBreak === true ? { ruleBreak: true } : {}) };
}

const cleanList = (raw, clean) => (Array.isArray(raw) ? raw.map(clean).filter(Boolean) : []);

/** The sanitised record of an item or of creation data (an empty record when there is none). */
export function itemHistoryOf(doc) {
  const raw = readFlag(doc, ITEM_HISTORY);
  const bag = isBag(raw) ? raw : {};
  const uses = isBag(bag.uses) ? bag.uses : {};
  const last = cleanList(uses.last, cleanUse).slice(-ITEM_HISTORY_USE_CAP);
  return {
    holder: cleanPerson(bag.holder),
    owners: cleanList(bag.owners, cleanOwner).slice(-ITEM_HISTORY_OWNER_CAP),
    uses: { count: Math.max(Math.floor(num(uses.count)), last.length), last }
  };
}

/** The flag update of a record, for `doc.update(historyUpdate(record))` or `updateSource`. */
export const historyUpdate = (record) => ({ [flagPath(ITEM_HISTORY)]: record });

const withRecord = (data, record) => withFlags(data, { [ITEM_HISTORY]: record });
const personOf = (actor) => ({ uuid: String(actor?.uuid ?? ''), name: String(actor?.name ?? '') });
const keepsNoOwner = (actor) => NOT_OWNER_TYPES.includes(actor?.type);

/**
 * Creation data with the record moved to the actor it lands on. A stash or vehicle changes nothing; an actor that is
 * already the holder changes nothing; another holder becomes a former owner (until `worldTime`); no holder: the actor is it.
 * @returns {object} `data` itself when nothing changes, else a copy
 */
export function withNewHolder(data, actor, worldTime = 0) {
  if (keepsNoOwner(actor) || !actor?.uuid) return data;
  const record = itemHistoryOf(data);
  if (record.holder?.uuid === actor.uuid) return data;
  const owners = record.holder
    ? [...record.owners, { ...record.holder, until: num(worldTime) }].slice(-ITEM_HISTORY_OWNER_CAP)
    : record.owners;
  return withRecord(data, { ...record, holder: personOf(actor), owners });
}

/**
 * Creation data of an item leaving `actor` by a sheet drop, stamped with `actor` as its holder when it has no record
 * (items from before the record existed), so the first move still names the giver. A stash or vehicle is not stamped.
 * @returns {object} `data` itself when nothing changes, else a copy
 */
export function withHolderIfUnrecorded(data, actor) {
  if (keepsNoOwner(actor) || !actor?.uuid) return data;
  const record = itemHistoryOf(data);
  if (record.holder) return data;
  return withRecord(data, { ...record, holder: personOf(actor) });
}

/** The record after one use: `count` + 1, the newest `ITEM_HISTORY_USE_CAP` kept. */
export function historyAfterUse(record, { at, by, kind, ruleBreak }) {
  const use = cleanUse({ at, by, kind, ruleBreak });
  const base = itemHistoryOf(withRecord({}, record));
  return { ...base, uses: { count: base.uses.count + 1, last: [...base.uses.last, use].slice(-ITEM_HISTORY_USE_CAP) } };
}

/**
 * The record of a stack after `incoming` merged into it: the target's record stays, and the incoming item's former
 * owners and its holder (it left them, at `at`) join the target's owners unless the target already names them.
 */
export function historyAfterMerge(target, incoming, at = 0) {
  const base = itemHistoryOf(withRecord({}, target));
  const other = itemHistoryOf(withRecord({}, incoming));
  const known = new Set([base.holder?.uuid, ...base.owners.map((o) => o.uuid)].filter(Boolean));
  const joining = [...other.owners, ...(other.holder ? [{ ...other.holder, until: num(at) }] : [])]
    .filter((o) => { if (known.has(o.uuid)) return false; known.add(o.uuid); return true; });
  return { ...base, owners: [...base.owners, ...joining].slice(-ITEM_HISTORY_OWNER_CAP) };
}
