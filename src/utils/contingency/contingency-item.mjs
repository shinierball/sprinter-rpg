/**
 * Contingency (10.99m, D7.5, D7.14): the item a `use` event-trigger row names, and the record of the rows whose Mana was paid in
 * advance. Pure over the actor, except the three writers of the `contingencySetUp` flag (`recordSetUp`, `clearSetUp`,
 * `pruneSetUp`), the only places that flag is read or written (rail 12).
 *
 * The flag is `{ entries: [{ sourceId, identifier, event, atBars, index, mana, at, manaRuleBreak, action, ruleBreak }] }`. An entry
 * belongs to the `use` row whose signature `{ sourceId, identifier, event, atBars }` it carries (review X2), its `index` only breaking
 * ties between rows with one signature, so deleting or reordering rows keeps each payment with a row of the same signature. A list,
 * not an object keyed by row: `setFlag` merges objects, so a removed key would survive.
 */
import { readFlag, writeFlag } from '../flags.mjs';

const SET_UP_FLAG = 'contingencySetUp';

/**
 * Whether `COGItem#roll()` does something with this item (documents/item.mjs), so a Contingency can use it: a spell, a skill, an
 * attack, loot that is not used junk, and gear with an activated ability or outcomes. Armour, a plain weapon and other gear never.
 * @param {Item} item
 * @returns {boolean}
 */
export function isContingencyUsable(item) {
  const type = item?.type;
  if (type === 'spell' || type === 'skill' || type === 'attack') return true;
  if (type === 'loot') return item.system?.used !== true;
  if (type === 'gear') return Boolean(item.system?.hasActivatedAbility) || (item.system?.outcomes?.length ?? 0) > 0;
  return false;
}

/**
 * The item a `use` row names: the first of the holder's own items, in collection order, that a Contingency can use and whose
 * `system.identifier` is `ref` (never a name, Principle 2). World items, the catalog and gear-granted stand-ins are not looked at.
 * @param {Actor} actor
 * @param {string} ref
 * @returns {Item|null}
 */
export function contingencyItemOf(actor, ref) {
  const id = typeof ref === 'string' ? ref.trim() : '';
  if (!actor || !id) return null;
  return Array.from(actor.items ?? []).find((item) => isContingencyUsable(item) && item.system?.identifier === id) ?? null;
}

/** Whether a Contingency naming this item must be set up (its Mana paid in advance, D7.14): a spell whose cast costs Mana. */
export function contingencyNeedsSetUp(item) {
  return item?.type === 'spell' && Number(item.system?.manaCost) > 0 && item.system?.freeCast !== true;
}

/** What identifies a `use` row's payment: its carrier, the item it names, its event and its Health Bar threshold. */
function signatureOf(sourceId, row) {
  return { sourceId: String(sourceId ?? ''), identifier: String(row?.identifier ?? '').trim(), event: String(row?.event ?? ''), atBars: Number(row?.atBars) || 0 };
}

const sameSignature = (a, b) => a.sourceId === b.sourceId && a.identifier === b.identifier && a.event === b.event && (Number(a.atBars) || 0) === b.atBars;

/** The stored entries, well-formed ones only. */
function entriesOf(actor) {
  const raw = readFlag(actor, SET_UP_FLAG)?.entries;
  return Array.isArray(raw) ? raw.filter((e) => e && typeof e === 'object' && typeof e.sourceId === 'string' && e.sourceId) : [];
}

/** The `use` rows of `source` with the signature `sig`, by index. */
function indexesWithSignature(source, sig) {
  const rows = Array.isArray(source?.system?.eventTriggers) ? source.system.eventTriggers : [];
  const out = [];
  rows.forEach((row, index) => {
    if (row?.kind === 'use' && sameSignature(signatureOf(source.id, row), sig)) out.push(index);
  });
  return out;
}

/** Each entry of `entries` (one signature) given to a row of `indexes`: its own index first, the rest in index order. */
function assignEntries(entries, indexes) {
  const assigned = new Map();
  const rest = [];
  for (const entry of entries) {
    const own = Number(entry.index);
    if (indexes.includes(own) && !assigned.has(own)) assigned.set(own, entry);
    else rest.push(entry);
  }
  for (const index of indexes) if (!assigned.has(index) && rest.length) assigned.set(index, rest.shift());
  return assigned;
}

/**
 * The set-up entry of the `use` row at `index` on `source` (an item the actor owns), or null when that row is not set up.
 * @param {Actor} actor
 * @param {Item} source the carrier
 * @param {number} index the row's index in `source.system.eventTriggers`
 * @returns {object|null}
 */
export function setUpEntryOf(actor, source, index) {
  const row = source?.system?.eventTriggers?.[index];
  if (!actor || row?.kind !== 'use') return null;
  const sig = signatureOf(source.id, row);
  const entries = entriesOf(actor).filter((e) => sameSignature(e, sig));
  if (!entries.length) return null;
  return assignEntries(entries, indexesWithSignature(source, sig)).get(Number(index)) ?? null;
}

/** The entries some `use` row on the actor still matches by signature. */
function liveEntries(actor, entries) {
  return entries.filter((e) => {
    const source = actor.items.get(e.sourceId);
    return Boolean(source) && indexesWithSignature(source, signatureOf(e.sourceId, e)).length > 0;
  });
}

/** Write the entries (the whole list). */
const writeEntries = (actor, entries) => writeFlag(actor, SET_UP_FLAG, { entries });

/**
 * Record a payment (D7.14 step 9). Stale entries are pruned in the same write.
 * @param {Actor} actor
 * @param {{ sourceId: string, identifier: string, event: string, atBars: number, index: number, mana: number, at: number, manaRuleBreak?: boolean, action?: object|null, ruleBreak?: boolean }} entry
 */
export async function recordSetUp(actor, entry) {
  const sig = signatureOf(entry.sourceId, entry);
  await writeEntries(actor, [...liveEntries(actor, entriesOf(actor)), { ...entry, ...sig, index: Number(entry.index) || 0 }]);
}

/**
 * Remove a payment once its Contingency has cast (the firing used it). Stale entries are pruned in the same write.
 * @param {Actor} actor
 * @param {object} entry one `setUpEntryOf` returned
 */
export async function clearSetUp(actor, entry) {
  const kept = entriesOf(actor).filter((e) => !(sameSignature(e, signatureOf(entry.sourceId, entry)) && Number(e.index) === Number(entry.index) && e.at === entry.at));
  await writeEntries(actor, liveEntries(actor, kept));
}

/**
 * Drop every entry no `use` row on the actor matches by signature (a re-pointed, deleted row or carrier loses its payment, 6328 a).
 * One write, only when something was dropped.
 * @param {Actor} actor
 * @returns {Promise<boolean>} whether anything was dropped
 */
export async function pruneSetUp(actor) {
  const entries = entriesOf(actor);
  const kept = liveEntries(actor, entries);
  if (kept.length === entries.length) return false;
  await writeEntries(actor, kept);
  return true;
}
