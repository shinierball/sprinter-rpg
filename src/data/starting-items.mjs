/**
 * Starting items for a race or class (spec 3.4 as amended by decision Q2).
 *
 * One shared `grantStartingItems(actor, source, options)` runs wherever a race or class is applied: the
 * applier (gaining a class, swapping a race or class) and the crawler creator's `buildPayload` through
 * `planStartingItems`. It shows a lightweight confirmation listing the items with one checkbox each. The
 * actor records each race or class source it has received starting items from (`startingItemsGranted`
 * flag), so applying the same source again never duplicates them. Items already given stay when the race or
 * class is removed. Granting a second time is permissive: it needs a Rule Break confirmation and the record
 * notes `ruleBreak: true`.
 *
 * Entries reference their item by `uuid` or `identifier` (never by name). `mode: 'choice'` entries are
 * answered from a tag `query` over the TagIndex. Companion entries (`actor:pet`, `actor:mount`) are reported as
 * skipped; with the `class-companions` live flag on they are offered instead (listed in `companions`, recorded, and a
 * card lets the player create the pet or mount). Entries that reference crafting tables wait for 3.15 S3.
 * A box template given to a crawler becomes a held box (an entry of `system.lootBoxes`), never an item.
 */
import { landItems } from '../utils/content-source.mjs';
import { tagIndex } from '../utils/tag/tag-index.mjs';
import { dialogAnswer } from '../utils/ui/dialog-answer.mjs';
import { choiceSelectHtml, readChoicePicks } from '../utils/ui/choice-picker.mjs';
import { confirmRuleBreak, withRuleBreak } from '../utils/rule-break.mjs';
import { resolveGrantDocument } from './race-class-grants.mjs';
import { stampCompendiumLink } from './compendium-sync.mjs';
import { escapeAttr } from '../utils/escape-attr.mjs';
import { readFlag, writeFlag } from '../utils/flags.mjs';
import { companionKind, isCompanionEntry } from './class-companions.mjs';
import { liveFlag } from '../utils/live-flags.mjs';
import { withStartingItemOf } from '../utils/character/race-class-flags.mjs';
import { isBoxTemplate } from '../documents/actor/gm-only-items.mjs';
import { addLootBoxes, canHoldLootBoxes, startingBoxEntry } from '../documents/actor/loot-box-entries.mjs';

const STARTING_ITEMS_KEY = 'startingItemsGranted';

/** The records of the sources an actor (or a plain view of one) has received starting items from, by source key. */
export function startingRecordsOf(actor) {
  return readFlag(actor, STARTING_ITEMS_KEY) ?? {};
}

/** Store the starting-items records on an actor (the whole map, so a caller passes the records it read plus its change). */
export function writeStartingRecords(actor, records) {
  return writeFlag(actor, STARTING_ITEMS_KEY, records);
}

/** The flag update that stores the starting-items records (a plan's `flagUpdates` entry). */
export function startingRecordsUpdate(records) {
  return { [STARTING_ITEMS_KEY]: records };
}


/** The stable key a race or class is recorded under (`race:<id>`), from its uuid, identifier or id. */
export function startingSourceKey(source) {
  const def = source?.def ?? {};
  const id = def.uuid || def.system?.identifier || def._id || def.id || '';
  return source?.type && id ? `${source.type}:${id}` : '';
}

/** The source's `startingItems` entries (a defensive copy; non-objects dropped). */
export function startingEntriesOf(source) {
  const rows = source?.def?.system?.startingItems;
  return Array.isArray(rows) ? rows.filter(r => r && typeof r === 'object') : [];
}

/** Candidate items for a `choice` entry: TagIndex matches of its tag query (and item type, when set). */
export function startingChoiceCandidates(entry) {
  const type = entry.itemType && !isCompanionEntry(entry) ? entry.itemType : undefined;
  try {
    return tagIndex.find(entry.query ?? null, type ? { type } : {}) || [];
  } catch {
    return [];
  }
}

/** Item creation data for a resolved document, with the entry's quantity. */
function itemDataFor(doc, entry, sourceKey) {
  const raw = typeof doc.toObject === 'function' ? doc.toObject() : structuredClone({ name: doc.name, type: doc.type, img: doc.img, system: doc.system ?? {} });
  delete raw._id;
  delete raw.id;
  raw.system = raw.system ?? {};
  if (Number(entry.quantity) > 1 || 'quantity' in raw.system) raw.system.quantity = Math.max(1, Number(entry.quantity) || 1);
  const stamped = withStartingItemOf(raw, sourceKey);
  stampCompendiumLink(stamped, doc);
  return stamped;
}

/**
 * Resolve a source's entries into creatable items (no document is created). Sync: `lookup(ref, itemType)` returns the
 * document a reference resolves to, or null (the planner passes a prefetched one; see `prefetchGrantDocuments`).
 * @param {{type: 'race'|'class', def: object}} source
 * @param {{ choices?: object, companions?: boolean }} options `choices`: `{ [entryIndex]: uuid | identifier }` answers for
 *   choice entries; `companions`: list a companion entry in `companions` instead of `skipped`
 * @param {(ref: object, itemType?: string) => object|null} lookup
 * @returns {{ sourceKey: string, items: Array<{index: number, entry: object, label: string, data: object}>,
 *   pending: Array<{index: number, entry: object, label: string, candidates: object[]}>,
 *   companions: Array<{index: number, entry: object, label: string, kind: 'pet'|'mount'}>,
 *   skipped: Array<{index: number, entry: object, reason: string}> }}
 */
export function planStartingItemsSync(source, options, lookup) {
  const sourceKey = startingSourceKey(source);
  const items = [];
  const pending = [];
  const companions = [];
  const skipped = [];
  const entries = startingEntriesOf(source);
  for (const [index, entry] of entries.entries()) {
    if (isCompanionEntry(entry)) {
      if (options.companions === true) companions.push({ index, entry, label: entry.label || String(entry.identifier ?? '') || 'Companion', kind: companionKind(entry) });
      else skipped.push({ index, entry, reason: 'companion' });
      continue;
    }
    let ref = entry;
    if (entry.mode === 'choice') {
      const picked = options.choices?.[index];
      if (!picked) {
        pending.push({ index, entry, label: entry.label || 'Choose an item', candidates: startingChoiceCandidates(entry) });
        continue;
      }
      ref = { uuid: String(picked), identifier: String(picked), itemType: entry.itemType };
    }
    const doc = lookup(ref, entry.itemType || undefined);
    if (!doc) {
      skipped.push({ index, entry, reason: 'unresolved' });
      continue;
    }
    items.push({ index, entry, label: entry.label || doc.name || ref.identifier, data: itemDataFor(doc, entry, sourceKey), uuid: String(doc.uuid ?? '') });
  }
  return { sourceKey, items, pending, companions, skipped };
}

const refKey = (ref, itemType) => `${itemType ?? ''}|${ref?.uuid ?? ''}|${ref?.identifier ?? ''}`;

/**
 * Resolve a source's entries into creatable items (no document is created). The references are resolved first (async,
 * packs included), then the sync core runs.
 * @param {{type: 'race'|'class', def: object}} source
 * @param {object} [options] `choices`: `{ [entryIndex]: uuid | identifier }` answers for choice entries
 * @returns {Promise<ReturnType<typeof planStartingItemsSync>>}
 */
async function planStartingItems(source, options = {}) {
  const wanted = [];
  planStartingItemsSync(source, options, (ref, itemType) => { wanted.push([ref, itemType]); return null; });
  const docs = new Map();
  for (const [ref, itemType] of wanted) docs.set(refKey(ref, itemType), await resolveGrantDocument(ref, itemType));
  return planStartingItemsSync(source, options, (ref, itemType) => docs.get(refKey(ref, itemType)) ?? null);
}

/** The record stored for a source once its starting items were given. */
export function recordFor(plan, ruleBreak, previous) {
  const companions = companionRecords(plan.companions, previous?.companions);
  return {
    items: plan.items.map(i => i.label),
    count: (previous?.count ?? 0) + 1,
    ...(ruleBreak || previous?.ruleBreak ? { ruleBreak: true } : {}),
    ...(companions ? { companions } : {})
  };
}

/**
 * The record's `companions` map: `{ [entryIndex]: { label, actorUuid, ruleBreak? } }`. An offered entry that is not yet made has
 * `actorUuid: ''`; an entry already made keeps its record when the source is given again. `undefined` when nothing is offered
 * and nothing was before (a record without the key means nothing was offered).
 */
function companionRecords(offered, previous) {
  const list = Array.isArray(offered) ? offered : [];
  if (!list.length) return previous && typeof previous === 'object' ? previous : undefined;
  const map = { ...(previous && typeof previous === 'object' ? previous : {}) };
  for (const c of list) if (!map[c.index]?.actorUuid) map[c.index] = { label: c.label, actorUuid: '' };
  return map;
}

/**
 * Confirmation dialog: the items listed with one checkbox each (all ticked); choice entries get a select.
 * @returns {Promise<{ accepted: number[], choices: Object<number, string> }|null>} null when skipped or closed
 */
async function promptStartingItems(source, plan) {
  const name = escapeAttr(source.def?.name);
  const rows = plan.items.map(i => `
    <label class="cog-starting-item" style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
      <input type="checkbox" name="starting-${Number(i.index)}" checked />
      <span>${escapeAttr(i.label)}${Number(i.entry.quantity) > 1 ? ` x${Number(i.entry.quantity)}` : ''}</span>
    </label>`);
  const picks = plan.pending.map(p => ({ key: p.index, candidates: p.candidates.map(c => ({ value: c.uuid, label: c.name })) }));
  for (const [i, p] of plan.pending.entries()) {
    rows.push(`
    <label class="cog-starting-item" style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
      <input type="checkbox" name="starting-${Number(p.index)}" checked />
      <span>${escapeAttr(p.label)}</span>
      ${choiceSelectHtml(picks[i])}
    </label>`);
  }
  const content = `<div class="cog-dialog-choices" style="padding:6px;font-family:'Oswald',sans-serif;">
    <p><strong>${name}</strong> gives these starting items. Untick any you do not want.</p>${rows.join('')}</div>`;
  for (const c of plan.companions ?? []) {
    rows.push(`
    <label class="cog-starting-item" style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
      <input type="checkbox" name="starting-${Number(c.index)}" checked />
      <span>${escapeAttr(c.label)} (you choose the animal next)</span>
    </label>`);
  }
  const indexes = [...plan.items.map(i => i.index), ...plan.pending.map(p => p.index), ...(plan.companions ?? []).map(c => c.index)];
  // Skip's null callback comes back as the string 'skip'; only the Give Items object is an answer.
  return dialogAnswer(await foundry.applications.api.DialogV2.wait({
    window: { title: `${source.def?.name ?? 'Starting'} Items` },
    position: { width: 380 },
    classes: ['cog-dialog', 'cog-choices-wizard'],
    content,
    buttons: [
      {
        action: 'give',
        icon: 'fas fa-check',
        label: 'Give Items',
        default: true,
        callback: (event, button) => {
          const form = button.form;
          const accepted = indexes.filter(i => form.querySelector(`[name="starting-${i}"]:checked`));
          return { accepted, choices: readChoicePicks(form, picks) };
        }
      },
      { action: 'skip', icon: 'fas fa-times', label: 'Skip', callback: () => null }
    ],
    rejectClose: false
  }));
}

/**
 * Give an actor the starting items of a race or class it has just received.
 *
 * Headless answers (tests, builders), in the style of the applier's `statPools`:
 * `options.startingItems === false` gives nothing; `options.startingItems = { accept?, choices? }` answers
 * without a dialog (`accept`: entry indexes to give, default all; `choices`: entry index to uuid/identifier).
 * With no answer, an interactive call shows the dialog and a non-interactive call gives every resolvable
 * fixed entry. A source already given needs a Rule Break confirmation (`options.ruleBreak: true` pre-confirms).
 *
 * @param {object} actor
 * @param {{type: 'race'|'class', def: object}} source
 * @param {object} [options]
 * @returns {Promise<{ granted: object[], skipped: object[], ruleBreak: boolean, companions: Array<{index: number, label: string, kind: string}>,
 *   sourceKey?: string, declined?: boolean }>} `companions` lists the offered companion entries (flag `class-companions` on)
 */
export async function grantStartingItems(actor, source, options = {}) {
  const result = { granted: [], skipped: [], ruleBreak: false, companions: [] };
  if (!actor || options.startingItems === false) return result;
  const entries = startingEntriesOf(source);
  const sourceKey = startingSourceKey(source);
  if (!entries.length || !sourceKey) return result;

  const answer = options.startingItems && typeof options.startingItems === 'object' ? options.startingItems : null;
  const interactive = Boolean(options.interactive || (typeof document !== 'undefined' && !options.skipDialog));

  const records = startingRecordsOf(actor);
  const previous = records[sourceKey];
  let ruleBreak = false;
  if (previous) {
    const res = await confirmRuleBreak({
      title: 'Starting Items Already Given',
      message: `${source.def?.name ?? 'This source'} already gave ${actor.name} its starting items. Give them again as a Rule Break?`,
      options
    });
    if (!res.confirmed) return { ...result, declined: true };
    ruleBreak = true;
  }

  const companions = liveFlag('class-companions');
  let plan = await planStartingItems(source, { choices: answer?.choices, companions });
  result.skipped = plan.skipped;
  let accepted = answer?.accept ? new Set(answer.accept) : null;
  if (!answer && interactive && (plan.items.length || plan.pending.length || plan.companions.length)) {
    const reply = await promptStartingItems(source, plan);
    if (!reply) return { ...result, declined: true };
    accepted = new Set(reply.accepted);
    if (plan.pending.length) {
      plan = await planStartingItems(source, { choices: reply.choices, companions });
      result.skipped = plan.skipped;
    }
  }

  result.skipped = [...result.skipped, ...plan.pending.map(p => ({ index: p.index, entry: p.entry, reason: 'unresolved-choice' }))];
  const chosen = plan.items.filter(i => !accepted || accepted.has(i.index));
  const offered = plan.companions.filter(c => !accepted || accepted.has(c.index));
  if (!chosen.length && !offered.length) return result;
  if (ruleBreak) {
    for (const i of chosen) i.data = withRuleBreak(i.data);
  }
  // A box template on a crawler is a held box, not an item
  const boxes = canHoldLootBoxes(actor) ? chosen.filter(i => isBoxTemplate(i.data)) : [];
  const items = chosen.filter(i => !boxes.includes(i));
  const created = typeof actor.createEmbeddedDocuments === 'function' && items.length
    ? await actor.createEmbeddedDocuments('Item', options.allowOffTheme === true ? items.map(i => i.data) : landItems(items.map(i => i.data)))
    : [];
  result.granted = created ?? [];
  result.lootBoxes = boxes.length ? await addLootBoxes(actor, boxes.map(i => startingBoxEntry(i))) : [];
  result.ruleBreak = ruleBreak;
  await writeFlag(actor, STARTING_ITEMS_KEY, {
    ...records,
    [sourceKey]: recordFor({ items: chosen, companions: offered }, ruleBreak, previous)
  });
  result.companions = offered.map(c => ({ index: c.index, label: c.label, kind: c.kind }));
  result.sourceKey = sourceKey;
  return result;
}
