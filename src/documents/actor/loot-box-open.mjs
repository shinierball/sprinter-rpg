/**
 * Opening loot boxes (7.3c; the loot box spec, D4, D6, D7, D8, D12, D14).
 *
 * The opener's client checks "in a safe room" (D7: a crawler token on a safe room scene). Anywhere else it asks a
 * lightweight Rule Break, never a block. It then asks the GM through one relay action, `lootBoxOpen`, authorized by ownership of the crawler (D8). The GM client does everything else in one batch:
 * 1. resolve and roll every box unit, in tier rank order (the registry), then box name, then entry id; a stack of N is N
 *    units, each rolled on its own;
 * 2. create every prize in one `createEmbeddedDocuments` call (if that throws, nothing is spent);
 * 3. add the gold in one update;
 * 4. spend the opened units in one write of the crawler's `system.lootBoxes` (`spendLootBoxUnits`; a stack at 0 goes);
 * 5. post the ceremony chat card (with a Watch button) and, for the GM, a whispered note of the generated entries left
 *    to finish and of every warning.
 * It returns the reveal list for the show. The loot is written before the show starts, so nothing is lost if the window
 * closes. With no GM connected the relay warns and nothing is spent.
 *
 * A box row whose kind asks for a pick (`apply.boxChoose`, the `choice` kind) makes the open two-pass. Before step 1 the
 * GM pre-scans every unit's rows. A pick with no answer, or with an answer not in the freshly computed candidates, is
 * pending: the call returns `{ error: 'needs-choices', pending, blocked }` having rolled, created and spent nothing. The
 * opener's client shows one picker and calls again with `choices: { '<entryId>:<unit>:<rowIndex>': uuid }`. A pick with no
 * candidates blocks its unit: that unit stays sealed (`empty`, not spent) and the GM is told, while the others open.
 *
 * The boxes are the crawler's held entries (`system.lootBoxes`, read as box views through `boxViews`), never items. The wire
 * and stored keys keep their 7.3 names: a relay `boxes[].itemId`, a pick key and a stored reveal's `itemId` hold the entry
 * id (a box moved off an item by the 7.24xd migration kept the item's id).
 *
 * What a box gives is its `contents` rows, run through each `CONFIG.COG.rowKinds.boxContents` kind's
 * `apply.boxOpen` handler (D4). A box with no rows (D6, 538 d) gives its tier's default: a GM's house table
 * (`lootbox.default.<tier>`) when one resolves, else one item from the tier's generator; when neither works, or the box
 * says `whenEmpty: 'keep'`, the unit is not spent and the GM is told. The session ledger records nothing (D14): the card
 * is the record.
 *
 * Does not import `actor.mjs`; the actor mixin delegates here.
 */
import { registerRelayAction, requestRelay, isNoGmReason } from '../../utils/gm-relay.mjs';
import { resolveActorByUuid } from '../../utils/actor-uuid.mjs';
import { runKeyed } from '../../utils/keyed-queue.mjs';
import { confirmRuleBreak } from '../../utils/rule-break.mjs';
import { ruleBreakBadgeHtml } from '../../utils/rule-break-visibility.mjs';
import { escapeAttr } from '../../utils/escape-attr.mjs';
import { promptChoicePicks } from '../../utils/ui/choice-picker.mjs';
import { firstScalar } from '../../utils/first-scalar.mjs';
import { slugifyIdentifier } from '../../utils/identifier.mjs';
import { seededIds } from '../../utils/stable-id.mjs';
import { getRowKind, kindOf } from '../../utils/row-kinds.mjs';
import { findCrawlerScene, isInSafeRoom } from '../../utils/floor/safe-room.mjs';
import {
  DEFAULT_LOOT_BOX_RANK, DEFAULT_LOOT_BOX_TIER, lootBoxTierDef, lootBoxTierRegistry
} from '../../data/loot-box-tiers.mjs';
import { sanitizeLootBox, inPartyBand, hasPartyBand } from '../../data/loot-box-rows.mjs';
import { boxPartySize } from './loot-box-party.mjs';
import { tomePayload } from '../../data/tome-payload.mjs';
import { skillPotionPayload } from '../../data/skill-potion-payload.mjs';
import { customItemPayload } from '../../data/custom-item-payload.mjs';
import { buildPayload } from '../../data/builders/item-payload.mjs';
import { startingChoiceCandidates } from '../../data/starting-items.mjs';
import { resolveGrantDocument } from '../../data/race-class-grants.mjs';
import { findCatalogEntry } from '../../content/catalog-lookup.mjs';
import { isBoxTemplate, refuseNamedBoxes } from './gm-only-items.mjs';
import { boxViews, canHoldLootBoxes, entryFromRow, lootBoxQueueKey, spendLootBoxUnits } from './loot-box-entries.mjs';
import { loadEnchantTable, rollEnchantTable } from '../item/enchant-table.mjs';
import { followTableRef, rollMagicItem } from '../item/magic-item-roll.mjs';
import { userOwnsActor } from './personal-space-links.mjs';
import { landItems } from '../../utils/content-source.mjs';
import { RANKED_ITEM_TYPES, isInventoryItem } from '../../utils/document-types.mjs';
import { withFlags } from '../../utils/flags.mjs';
import { withLootBox, lootBoxOf, prerollOf, lootBoxOpenPatch, withLootBoxGmNote } from '../../utils/loot/loot-flags.mjs';
import { gmWhisper } from '../../utils/owner-recipients.mjs';
import { currentImbalance } from '../../utils/imbalance/imbalance-setting.mjs';
import { shiftedLootTier } from '../../utils/imbalance/loot-shift.mjs';

/** The one GM relay action of an open. */
export const RELAY_ACTION_LOOT_BOX_OPEN = 'lootBoxOpen';
/** The `data-action` of the card's Watch button (`src/chat/actions/index.mjs`). */
const LOOT_BOX_WATCH_ACTION = 'lootBoxWatch';

/** Localized open text; the key itself when the lang file has no entry. */
export function boxText(key, data = {}) {
  const i18n = globalThis.game?.i18n;
  if (i18n?.has?.(key) && typeof i18n.format === 'function') return i18n.format(key, data);
  return key;
}

/** The units a box view holds (0 for anything that is not one). */
const unitsOfView = (view) => Math.max(0, Math.trunc(Number(view?.quantity)) || 0);

// --- pure planning and folding -----------------------------------------------------------------------------------------

/**
 * Pure: the open order. One entry per unit: tier rank ascending (ties by registry order), then box name, then entry id.
 * An unknown tier reads as bronze.
 * @param {object[]} views box views (`boxViews`; one with no units is left out)
 * @param {Record<string, object>} [tierRegistry] the tier registry (default `CONFIG.COG.lootBoxTiers`)
 * @param {Record<string, number>} [unitsById] at most this many units of an entry (default: all of its stack)
 * @returns {Array<{ itemId: string, tier: string, unit: number, name: string }>} `itemId` holds the entry id (the 7.3 key)
 */
export function planOpenOrder(views, tierRegistry = lootBoxTierRegistry(), unitsById = {}) {
  const registry = tierRegistry && typeof tierRegistry === 'object' ? tierRegistry : lootBoxTierRegistry();
  const order = Object.keys(registry);
  const tierOf = (raw) => {
    const id = String(firstScalar(raw)).trim().toLowerCase();
    return Object.hasOwn(registry, id) ? id : DEFAULT_LOOT_BOX_TIER;
  };
  const rankOf = (id) => (Number.isFinite(registry[id]?.rank) ? registry[id].rank : DEFAULT_LOOT_BOX_RANK);
  const indexOf = (id) => {
    const i = order.indexOf(id);
    return i === -1 ? order.length : i;
  };
  const entries = Array.from(views ?? []).filter((view) => unitsOfView(view) > 0).map((view) => {
    const tier = tierOf(view.box?.tier ?? view.tier);
    const cap = Number(unitsById?.[view.id]);
    const units = Number.isFinite(cap) && cap >= 0 ? Math.min(unitsOfView(view), Math.trunc(cap)) : unitsOfView(view);
    return { tier, rank: rankOf(tier), index: indexOf(tier), name: String(view.name ?? ''), id: String(view.id ?? ''), units };
  });
  entries.sort((a, b) => (a.rank - b.rank) || (a.index - b.index) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  return entries.flatMap((e) => Array.from({ length: e.units }, (_, unit) => ({ itemId: e.id, tier: e.tier, unit, name: e.name })));
}

/**
 * Pure: what an unfilled box gives (D6, 538 d): a house table row when the tier's house table resolved, else one
 * generated item when the tier names a generator, else nothing.
 * @param {object} tierDef `lootBoxTierDef(tier)`
 * @param {{ houseTableFound?: boolean }} [found]
 * @returns {object[]} box rows
 */
export function defaultBoxContents(tierDef, { houseTableFound = false } = {}) {
  if (houseTableFound && tierDef?.houseTableKey) return [{ kind: 'table', tableKey: tierDef.houseTableKey, quantity: 1 }];
  if (tierDef?.generator) return [{ kind: 'magicItem', generator: '', tier: '', quantity: 1 }];
  return [];
}

/**
 * Pure: the gold an unfilled box also gives, the tier's usual gold (core pp. 216-218): one gold row, or nothing when the
 * tier names no formula.
 * @param {object} tierDef `lootBoxTierDef(tier)`
 * @returns {object[]} box rows
 */
function defaultBoxGold(tierDef) {
  return tierDef?.goldFormula ? [{ kind: 'gold', formula: tierDef.goldFormula }] : [];
}

/**
 * Pure: fold resolved units into one write: the item creates (each with the `lootBox` provenance flag), one gold delta,
 * and the reveal list (each item prize points at its create by `createIndex`).
 * @param {object[]} resolved units `{ itemId, name, tier, unit, empty, prizes }`
 * @param {{ openedAt?: number }} [opts]
 * @returns {{ creates: object[], goldDelta: number, reveals: object[] }}
 */
export function foldPrizes(resolved, { openedAt = Date.now() } = {}) {
  const creates = [];
  let goldDelta = 0;
  const reveals = Array.from(resolved ?? []).map((unit) => {
    const prizes = [];
    let gold = 0;
    for (const prize of unit?.prizes ?? []) {
      if (prize?.type === 'item') {
        const data = structuredClone(prize.data ?? {});
        delete data._id;
        const stamped = withLootBox(data, { tier: unit.tier, boxName: unit.name, openedAt });
        const createIndex = creates.push(stamped) - 1;
        prizes.push({
          type: 'item',
          name: prize.name || data.name || '',
          img: prize.img || data.img || '',
          itemType: data.type || '',
          quantity: Number(prize.quantity) || Number(data.system?.quantity) || 1,
          label: prize.label || '',
          lines: Array.isArray(prize.lines) ? [...prize.lines] : [],
          pendingLines: Array.isArray(prize.pendingLines) ? prize.pendingLines.filter((i) => Number.isInteger(i) && i >= 0) : [],
          pending: Number(prize.pending) || 0,
          generated: prize.generated === true,
          chosen: prize.chosen === true,
          createIndex
        });
      } else if (prize?.type === 'gold') {
        const amount = Math.max(0, Math.floor(Number(prize.amount) || 0));
        gold += amount;
        prizes.push({ type: 'gold', amount, label: prize.label || '' });
      } else if (prize?.type === 'line') {
        prizes.push({ type: 'line', text: String(prize.text ?? ''), notice: prize.notice === true });
      }
    }
    goldDelta += gold;
    return { itemId: unit.itemId, name: unit.name, tier: unit.tier, unit: unit.unit, empty: unit.empty === true, prizes, gold };
  });
  return { creates, goldDelta, reveals };
}

/**
 * Pure: the view both renderers share (the ceremony card here, the show window in 7.3e): per box its tier's label,
 * colour and icon, and its prizes as display entries.
 * @param {{ actorName?: string, reveals?: object[], ruleBreak?: boolean, gold?: number }} result
 */
export function lootBoxRevealView(result = {}) {
  const reveals = Array.isArray(result.reveals) ? result.reveals : [];
  const boxes = reveals.map((r) => {
    const def = lootBoxTierDef(r.tier);
    return {
      name: r.name || '', tier: def.id, tierLabel: def.label, color: def.color, icon: def.icon, fx: def.fx,
      empty: r.empty === true, gold: Number(r.gold) || 0,
      prizes: (r.prizes ?? []).map((p) => ({ ...p }))
    };
  });
  return {
    actorName: result.actorName || '',
    ruleBreak: result.ruleBreak === true,
    gold: Number(result.gold) || 0,
    opened: boxes.filter((b) => !b.empty).length,
    total: boxes.length,
    boxes
  };
}

// --- the services the boxOpen handlers read (GM side) -----------------------------------------------------------------

const asPlain = (doc) => (typeof doc?.toObject === 'function' ? doc.toObject() : structuredClone(doc));

/** A prize document by uuid, else by identifier (world, packs, then the catalogs), as plain data. */
async function resolvePrizeDocument(ref, type = '') {
  const uuid = typeof ref?.uuid === 'string' ? ref.uuid.trim() : '';
  const identifier = typeof ref?.identifier === 'string' ? ref.identifier.trim() : '';
  if (!uuid && !identifier) return null;
  let doc = await resolveGrantDocument({ uuid, identifier }, type || undefined);
  if (!doc && identifier && !RANKED_ITEM_TYPES.includes(type)) {
    const entry = findCatalogEntry('items', identifier);
    if (entry && (!type || entry.type === type)) doc = entry;
  }
  if (!doc) return null;
  const plain = asPlain(doc);
  const source = typeof doc.uuid === 'string' && doc.uuid.startsWith('Compendium.') ? doc.uuid : '';
  if (source) plain._stats = { ...(plain._stats ?? {}), compendiumSource: source };
  return plain;
}

/** Create data from a document's data: no id, folder, sort or ownership; gear arrives unequipped. */
function prizeData(data) {
  const out = structuredClone(data ?? {});
  for (const key of ['_id', 'id', 'folder', 'sort', 'ownership', 'uuid']) delete out[key];
  out.system = out.system ?? {};
  if ('equipped' in out.system) out.system.equipped = false;
  return out;
}

/** `quantity` units of a document: a loot item as one stack, anything else as that many items. */
function itemPrizes(data, quantity) {
  const q = Math.max(1, Math.trunc(Number(quantity)) || 1);
  const clean = prizeData(data);
  const base = { type: 'item', name: clean.name ?? '', img: clean.img ?? '' };
  if (clean.type === 'loot') {
    clean.system.quantity = q;
    return [{ ...base, data: clean, quantity: q }];
  }
  return Array.from({ length: q }, () => ({ ...base, data: structuredClone(clean), quantity: 1 }));
}

/** A spell prize: a Tome of the spell (537 a). */
function tomePrize(spell, rank = 1) {
  const name = String(spell?.name ?? '').trim() || 'Spell';
  const identifier = String(spell?.system?.identifier ?? spell?.identifier ?? '').trim() || slugifyIdentifier(name);
  const data = tomePayload({ name, identifier }, rank);
  return { type: 'item', data, name: data.name, img: data.img ?? '', quantity: 1 };
}

/** A skill prize: a skill potion of `ranks` Ranks; `stem` names it ("<stem>: <Skill>") when the row names one. */
function skillPotionPrize(skill, ranks = 1, stem = '') {
  const name = String(skill?.name ?? '').trim() || 'Skill';
  const identifier = String(skill?.system?.identifier ?? skill?.identifier ?? '').trim() || slugifyIdentifier(name);
  const cleanStem = String(stem ?? '').trim();
  const data = skillPotionPayload({ name, identifier }, ranks, { name: cleanStem ? `${cleanStem}: ${name}` : '' });
  return { type: 'item', data, name: data.name, img: data.img ?? '', quantity: 1 };
}

/**
 * A skill potion of a custom (write-in) Skill named `name`: the Skill is built the way an experience write-in is
 * (`customItemPayload`), and its identifier is the potion's; using the potion makes the Skill on the crawler.
 */
function customSkillPotionPrize(name, ranks = 1, stem = '') {
  const skill = customItemPayload('skill', String(name ?? '').trim() || 'Skill');
  return skillPotionPrize({ name: skill.name, identifier: skill.system?.identifier ?? '' }, ranks, stem);
}

/** A placeholder loot item the GM renames to the real thing: `name`, with `description` (plain text) as its description. */
function placeholderItemPrize(name, description = '') {
  const itemName = String(name ?? '').trim() || 'Item';
  const words = String(description ?? '').trim();
  const data = buildPayload('loot', {
    name: itemName,
    system: { quantity: 1, lootType: 'treasure', ...(words ? { description: `<p>${escapeAttr(words)}</p>` } : {}) }
  });
  return { type: 'item', data, name: data.name, img: data.img ?? '', quantity: 1 };
}

/** Candidates in a `choice` list: more than this are cut. */
export const CHOICE_CANDIDATE_CAP = 500;

/**
 * The picks of a `choice` row: TagIndex matches of its query and item type, deduplicated by identifier (first wins), with
 * pre-rolled world items dropped, non-inventory types dropped when the row names no type, sorted by name, capped.
 * @param {{ query?: object, itemType?: string }} spec
 * @returns {Array<{ uuid: string, identifier: string, name: string, img: string, type: string }>}
 */
export function choiceCandidates(spec = {}) {
  const itemType = String(spec?.itemType ?? '');
  const seen = new Set();
  const out = [];
  for (const entry of startingChoiceCandidates({ query: spec?.query ?? null, itemType })) {
    if (!entry?.uuid) continue;
    if (!itemType && !isInventoryItem(entry)) continue;
    if (prerollOf(entry.document)) continue;
    const key = entry.identifier || entry.uuid;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ uuid: entry.uuid, identifier: entry.identifier || '', name: entry.name || '', img: entry.img || '', type: entry.type || '' });
  }
  out.sort((a, b) => a.name.localeCompare(b.name) || a.uuid.localeCompare(b.uuid));
  if (out.length > CHOICE_CANDIDATE_CAP) {
    console.warn(`Sprinter RPG | A loot box choice offers ${out.length} candidates; only the first ${CHOICE_CANDIDATE_CAP} are listed.`);
    out.length = CHOICE_CANDIDATE_CAP;
  }
  return out;
}

/** An integer or a Roll formula, floored at 0; null when it cannot be rolled. */
async function rollGoldFormula(raw) {
  const val = firstScalar(raw);
  const formula = typeof val === 'number' ? String(val) : (typeof val === 'string' ? val.trim() : '');
  if (!formula) return null;
  const flat = Number(formula);
  if (Number.isFinite(flat)) return Math.max(0, Math.floor(flat));
  const RollClass = globalThis.Roll;
  if (typeof RollClass !== 'function') return null;
  if (typeof RollClass.validate === 'function' && !RollClass.validate(formula)) return null;
  try {
    const roll = await new RollClass(formula).evaluate();
    const total = Number(roll?.total);
    return Number.isFinite(total) ? Math.max(0, Math.floor(total)) : null;
  } catch {
    return null;
  }
}

/** The services object a boxOpen handler reads (`row-kinds.mjs` documents it). */
export function boxOpenServices({ actor = null, sources, rng, floor } = {}) {
  return {
    resolveDocument: resolvePrizeDocument,
    itemPrizes,
    tomePrize,
    skillPotionPrize,
    customSkillPotionPrize,
    placeholderItemPrize,
    choiceCandidates,
    rollGold: rollGoldFormula,
    loadTable: (ref) => loadEnchantTable(ref, { sources }),
    followTableRef: (uuid) => followTableRef(uuid, { sources }),
    rollTable: (snapshot) => rollEnchantTable(snapshot),
    rollMagicItem: (spec) => rollMagicItem(spec, { actor, sources, rng, floor }),
    text: boxText
  };
}

// --- one unit ----------------------------------------------------------------------------------------------------------

/** Run every row of one unit through its kind's handler; `answers` (row index to uuid) give each picked row `ctx.choice`. */
async function runRows(rows, ctx, answers = new Map()) {
  const acc = { prizes: [], warnings: [] };
  for (const [rowIndex, row] of rows.entries()) {
    // A row banded to another party size is not a missing prize: skipped silently (its index stays, picks key on it)
    if (ctx.party && !inPartyBand(row, ctx.party.size)) continue;
    const id = kindOf('boxContents', row);
    const def = getRowKind('boxContents', id);
    const handler = def?.apply?.boxOpen;
    if (typeof handler !== 'function') {
      const text = boxText('COG.LootBoxOpen.UnknownKind', { kind: id });
      acc.warnings.push(text);
      acc.prizes.push({ type: 'line', text, notice: true });
      continue;
    }
    try {
      const choice = answers.has(rowIndex) ? { choice: { uuid: answers.get(rowIndex) } } : {};
      await handler(acc, row, { ...ctx, arrayKey: 'boxContents', stage: 'boxOpen', ...choice });
    } catch (err) {
      const text = boxText('COG.LootBoxOpen.KindFailed', { kind: id, error: String(err?.message ?? err) });
      console.warn(`Sprinter RPG | ${text}`, err);
      acc.warnings.push(text);
      acc.prizes.push({ type: 'line', text, notice: true });
    }
  }
  return acc;
}

const givesSomething = (prizes) => prizes.some((p) => p?.type === 'item' || p?.type === 'gold');

/**
 * Resolve one unit: its rows, or the tier's default when it has none. A default that gave nothing (no generator, no
 * generator tables, a homebrew tier with neither), a box kept sealed and a unit whose pick has no candidates
 * (`blocked`, the labels of those picks) are `empty`: not spent, the GM told. `answers` are the unit's picks by row index.
 */
async function resolveUnit(actor, view, entry, { services, houseTables, answers, blocked = [], party, lootSteps = 0, stage = null }) {
  const box = sanitizeLootBox(view.box);
  const tierDef = lootBoxTierDef(entry.tier);
  // The AI Imbalance shift: what the box generates is rolled at a higher tier; the box itself keeps its own
  const shift = shiftedLootTier(tierDef.id, lootSteps);
  const lootDef = lootBoxTierDef(shift.id);
  const notes = [];
  const where = { box: entry.name || view.name || '', actor: actor.name ?? '' };
  if (blocked.length) {
    return {
      itemId: view.id, name: entry.name, tier: tierDef.id, unit: entry.unit, empty: true,
      prizes: [{ type: 'line', text: boxText('COG.LootBoxOpen.ChoiceEmptyReveal'), notice: true }],
      warnings: blocked.map((label) => boxText('COG.LootBoxOpen.ChoiceEmptyWarn', { ...where, label }))
    };
  }
  let rows = box.contents;
  const banded = hasPartyBand(rows);
  let defaulted = false;
  let kept = false;
  // A box whose every row is banded away for this party opens as an empty box does
  if (!rows.length || (party && !rows.some((row) => inPartyBand(row, party.size)))) {
    defaulted = true;
    if (box.whenEmpty === 'keep') {
      kept = true;
      rows = [];
    } else {
      if (!houseTables.has(lootDef.id)) {
        const found = lootDef.houseTableKey ? await services.loadTable({ key: lootDef.houseTableKey }) : null;
        houseTables.set(lootDef.id, Boolean(found));
      }
      rows = defaultBoxContents(lootDef, { houseTableFound: houseTables.get(lootDef.id) });
    }
  }
  // D2.2: only what the box generates is shifted: the tier's default (a defaulted box that is not kept) and a magicItem row with no tier of its own.
  // A hand-filled box of named tiers and plain items rolls nothing at the shifted tier, so it has no shift to report.
  const usesShift = (defaulted && !kept) || rows.some((row) => row.kind === 'magicItem' && !row.tier);
  if (lootSteps > 0 && usesShift) {
    const stageLabel = stage ? boxText(stage.labelKey) : '';
    const shown = stage && stageLabel !== stage.labelKey ? stageLabel : (stage?.label ?? '');
    const key = shift.clamped ? 'COG.Imbalance.LootShiftTop' : 'COG.Imbalance.LootShifted';
    if (shift.clamped || shift.id !== shift.from) notes.push(boxText(key, { stage: shown, from: tierDef.label, to: lootDef.label }));
  }
  const ctx = { actor, box: { itemId: view.id, name: entry.name, tier: tierDef.id, lootTier: lootDef.id }, tierDef: lootDef, depth: 1, services, party: defaulted ? null : party };
  const acc = await runRows(rows, ctx, answers);
  const fromHouseTable = defaulted && rows[0]?.kind === 'table';
  const empty = defaulted && !fromHouseTable && !givesSomething(acc.prizes);
  if (empty) {
    acc.warnings.push(boxText(kept ? 'COG.LootBoxOpen.KeptWarn' : 'COG.LootBoxOpen.EmptyWarn', where));
    acc.prizes = [{ type: 'line', text: boxText('COG.LootBoxOpen.EmptyReveal'), notice: true }];
  } else if (defaulted && !kept && !fromHouseTable) {
    const gold = await runRows(defaultBoxGold(lootDef), ctx, new Map());
    acc.prizes.push(...gold.prizes);
    acc.warnings.push(...gold.warnings);
  }
  if (banded && party && !defaulted) {
    acc.prizes.unshift({ type: 'line', text: boxText('COG.LootBoxOpen.PartyCounted', { size: party.size }) });
    if (party.source === 'alone') acc.warnings.push(boxText('COG.LootBoxOpen.PartyAlone', { name: actor.name ?? '' }));
  }
  return { itemId: view.id, name: entry.name, tier: tierDef.id, unit: entry.unit, empty, prizes: acc.prizes, warnings: acc.warnings, notes };
}

// --- the chat cards ----------------------------------------------------------------------------------------------------

function prizeHtml(prize) {
  if (prize.type === 'item') {
    const qty = prize.quantity > 1 ? ` x${prize.quantity}` : '';
    const label = prize.label ? ` <em>(${escapeAttr(prize.label)})</em>` : '';
    const chosen = prize.chosen ? ` <span class="cog-state-badge cog-lootbox-chosen">${escapeAttr(boxText('COG.LootBoxOpen.CardChosen'))}</span>` : '';
    const lines = prize.lines?.length ? `<br><small>${prize.lines.map((l) => escapeAttr(l)).join('<br>')}</small>` : '';
    return `<li class="cog-lootbox-prize"><strong>${escapeAttr(prize.name)}</strong>${escapeAttr(qty)}${chosen}${label}${lines}</li>`;
  }
  if (prize.type === 'gold') {
    const label = prize.label ? ` <em>(${escapeAttr(prize.label)})</em>` : '';
    return `<li class="cog-lootbox-prize cog-lootbox-gold">${escapeAttr(boxText('COG.LootBoxOpen.CardGold', { amount: prize.amount }))}${label}</li>`;
  }
  return `<li class="cog-lootbox-line${prize.notice ? ' cog-lootbox-notice' : ''}"><em>${escapeAttr(prize.text)}</em></li>`;
}

/** The ceremony card's HTML from the shared view. */
export function lootBoxCardHtml(view) {
  const badge = view.ruleBreak ? ` ${ruleBreakBadgeHtml()}` : '';
  const boxes = view.boxes.map((b) => {
    const chip = `<span class="cog-tier-chip cog-fg-dyn" style="--cog-fg-dyn: ${escapeAttr(b.color)};"><i class="${escapeAttr(b.icon)}"></i> ${escapeAttr(b.tierLabel)}</span>`;
    const kept = b.empty ? ` <span class="cog-state-badge">${escapeAttr(boxText('COG.LootBoxOpen.CardKept'))}</span>` : '';
    return `<div class="cog-lootbox-card-box" data-tier="${escapeAttr(b.tier)}">${chip} <strong>${escapeAttr(b.name)}</strong>${kept}`
      + `<ul class="cog-lootbox-prizes">${b.prizes.map(prizeHtml).join('')}</ul></div>`;
  }).join('');
  const gold = view.gold > 0 ? `<p class="cog-lootbox-gold-total"><strong>${escapeAttr(boxText('COG.LootBoxOpen.CardGoldTotal', { amount: view.gold }))}</strong></p>` : '';
  const opened = escapeAttr(boxText('COG.LootBoxOpen.CardOpened', { actor: view.actorName, count: view.opened, total: view.total }));
  return `<div class="cog-chat-card cog-lootbox-card"><header><strong>${escapeAttr(boxText('COG.LootBoxOpen.CardTitle'))}</strong>${badge}</header>`
    + `<p>${opened}</p>${boxes}${gold}`
    + `<button type="button" data-action="${LOOT_BOX_WATCH_ACTION}"><i class="fa-solid fa-play"></i> ${escapeAttr(boxText('COG.LootBoxOpen.Watch'))}</button></div>`;
}

/** The GM's note: generated items with entries to finish (with a link to each) and every warning. '' when there is none. */
export function lootBoxGmNoteHtml(reveals, warnings, notes = []) {
  const pending = [];
  for (const r of reveals ?? []) {
    for (const p of r.prizes ?? []) {
      if (p.type !== 'item' || !(p.pending > 0)) continue;
      const link = p.uuid ? ` @UUID[${p.uuid}]{${boxText('COG.LootBoxOpen.OpenItem')}}` : '';
      pending.push(`<li><strong>${escapeAttr(p.name)}</strong>: ${escapeAttr(boxText('COG.LootBoxOpen.GmPending', { count: p.pending }))}${escapeAttr(link)}</li>`);
    }
  }
  const warned = [...new Set(warnings ?? [])].map((w) => `<li>${escapeAttr(w)}</li>`);
  const noted = [...new Set(notes ?? [])].map((n) => `<li>${escapeAttr(n)}</li>`);
  if (!pending.length && !warned.length && !noted.length) return '';
  return `<div class="cog-chat-card cog-lootbox-gm-note"><header><strong>${escapeAttr(boxText('COG.LootBoxOpen.GmTitle'))}</strong></header>`
    + (pending.length ? `<ul>${pending.join('')}</ul>` : '') + (warned.length ? `<ul class="cog-lootbox-warnings">${warned.join('')}</ul>` : '')
    + (noted.length ? `<ul class="cog-lootbox-notes">${noted.join('')}</ul>` : '') + '</div>';
}

/** Post the ceremony card (public, authored by the opener) and the GM's whispered note. Returns the card. */
async function postCards(actor, result, user) {
  const ChatMessageClass = globalThis.ChatMessage;
  if (typeof ChatMessageClass?.create !== 'function') return null;
  const view = lootBoxRevealView(result);
  const speaker = ChatMessageClass.getSpeaker?.({ actor }) ?? {};
  const author = user?.id && !user.isGM ? { author: user.id } : {};
  const card = await ChatMessageClass.create(withFlags({ speaker, content: lootBoxCardHtml(view), ...author }, {
    ...lootBoxOpenPatch({
      actorUuid: result.actorUuid, actorName: result.actorName, reveals: result.reveals,
      ruleBreak: result.ruleBreak, gold: result.gold, openedAt: result.openedAt
    }),
    ...(result.ruleBreak ? { ruleBreak: true } : {})
  }));
  const note = lootBoxGmNoteHtml(result.reveals, result.warnings, result.notes);
  if (note) {
    const whisper = gmWhisper();
    await ChatMessageClass.create(withLootBoxGmNote({ speaker, content: note, whisper }));
  }
  return card;
}

// --- the GM side -------------------------------------------------------------------------------------------------------

function notify(level, message) {
  globalThis.ui?.notifications?.[level]?.(message);
}

/** The held boxes and unit caps a request names (`boxes[].itemId` holds an entry id); every held box when it names none. */
function requestedBoxes(views, request) {
  if (!Array.isArray(request?.boxes)) return { views, caps: {} };
  const byId = new Map(views.map((view) => [view.id, view]));
  const picked = [];
  const caps = {};
  for (const entry of request.boxes) {
    const id = String(firstScalar(entry?.itemId ?? '')).trim();
    const view = id ? byId.get(id) : null;
    if (!view || picked.includes(view)) continue;
    picked.push(view);
    const units = Number(entry?.units);
    if (Number.isFinite(units) && units >= 0) caps[id] = Math.trunc(units);
  }
  return { views: picked, caps };
}

/**
 * Spend the opened units of each box, and add the boxes won as prizes, in one write (inside the open's queue job, which the
 * entry writers share).
 */
async function spendUnits(actor, reveals, won = []) {
  const counts = {};
  for (const r of reveals) if (!r.empty) counts[r.itemId] = (counts[r.itemId] ?? 0) + 1;
  await spendLootBoxUnits(actor, counts, { held: true, add: won });
}

/** The held box a box-template prize becomes (a box in a box): a copy of the template, awarded by the box it came out of. */
function prizeBoxEntry(data) {
  const uuid = String(data._stats?.compendiumSource ?? '');
  return entryFromRow({ tier: data.system?.box?.tier, quantity: data.system?.quantity, uuid }, { ...data, uuid }, { sourceName: lootBoxOf(data)?.boxName ?? '' });
}

// --- picks before the open (the two-pass protocol) ---------------------------------------------------------------------

/** The key of one pick: the box's entry id, the unit within its stack (`planOpenOrder`'s), the row's index in its contents. */
export const choiceKey = (itemId, unit, rowIndex) => `${itemId}:${unit}:${rowIndex}`;
const CHOICE_KEY_PATTERN = /^[A-Za-z0-9]{16}:\d{1,4}:\d{1,4}$/;
/** At most this many answers are read from one request. */
export const CHOICE_ANSWER_LIMIT = 200;
const CHOICE_VALUE_MAX = 256;

/**
 * Pure: a request's `choices` as a plain `{ key: uuid }` object. Keys must be pick keys, values non-empty strings of at most
 * 256 characters; at most 200 answers are kept. Anything else is dropped.
 * @param {*} raw
 * @returns {Record<string, string>}
 */
export function sanitizeLootBoxChoices(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const [key, value] of Object.entries(raw)) {
    if (count >= CHOICE_ANSWER_LIMIT) break;
    if (!CHOICE_KEY_PATTERN.test(key) || typeof value !== 'string') continue;
    const uuid = value.trim();
    if (!uuid || uuid.length > CHOICE_VALUE_MAX) continue;
    out[key] = uuid;
    count += 1;
  }
  return out;
}

/** The kind's pick for one row (`apply.boxChoose`), or null when the row needs none. A throw reads as nothing to pick. */
function askRow(choose, row, ctx) {
  let res;
  try {
    res = choose(row, ctx);
  } catch (err) {
    console.warn('Sprinter RPG | A loot box pick could not list its candidates.', err);
    return { label: String(row?.label ?? ''), itemType: '', rank: 1, candidates: [] };
  }
  if (!res || typeof res !== 'object') return null;
  const candidates = (Array.isArray(res.candidates) ? res.candidates : [])
    .filter((c) => typeof c?.uuid === 'string' && c.uuid)
    .map((c) => ({ uuid: c.uuid, name: String(c.name ?? ''), img: String(c.img ?? ''), type: String(c.type ?? '') }));
  const rank = Math.trunc(Number(res.rank));
  return { label: String(res.label ?? ''), itemType: String(res.itemType ?? ''), rank: Number.isFinite(rank) && rank > 0 ? rank : 1, candidates };
}

/**
 * The pre-scan: every row of every planned unit whose kind has `apply.boxChoose`. Rolls nothing and writes nothing.
 * A pick with no candidates blocks its unit (its other picks are not asked); one whose answer is a fresh candidate is
 * answered; any other is pending. The candidates of a row are computed once for every unit of its stack.
 * @returns {{ pending: object[], blocked: object[], answers: Map<string, Map<number, string>>, blockedUnits: Map<string, string[]> }}
 */
function scanChoices(actor, plan, byId, choices, services, party) {
  const pending = [];
  const blocked = [];
  const answers = new Map();
  const blockedUnits = new Map();
  const asked = new Map();
  const units = new Map();
  for (const entry of plan) units.set(entry.itemId, (units.get(entry.itemId) ?? 0) + 1);
  for (const entry of plan) {
    const view = byId.get(entry.itemId);
    if (!view) continue;
    const rows = sanitizeLootBox(view.box).contents;
    const tierDef = lootBoxTierDef(entry.tier);
    const ctx = { actor, box: { itemId: view.id, name: entry.name, tier: tierDef.id }, tierDef, depth: 1, services, party, arrayKey: 'boxContents', stage: 'boxChoose' };
    const unitKey = `${entry.itemId}:${entry.unit}`;
    const unitPending = [];
    const unitBlocked = [];
    const unitAnswers = new Map();
    for (const [rowIndex, row] of rows.entries()) {
      if (!inPartyBand(row, party.size)) continue;
      const choose = getRowKind('boxContents', kindOf('boxContents', row))?.apply?.boxChoose;
      if (typeof choose !== 'function') continue;
      const rowKey = `${entry.itemId}:${rowIndex}`;
      if (!asked.has(rowKey)) asked.set(rowKey, askRow(choose, row, ctx));
      const ask = asked.get(rowKey);
      if (!ask) continue;
      const key = choiceKey(entry.itemId, entry.unit, rowIndex);
      if (!ask.candidates.length) {
        unitBlocked.push(ask.label);
        blocked.push({ key, itemId: entry.itemId, unit: entry.unit, boxName: entry.name, label: ask.label });
        continue;
      }
      const picked = choices[key];
      if (picked && ask.candidates.some((c) => c.uuid === picked)) {
        unitAnswers.set(rowIndex, picked);
        continue;
      }
      unitPending.push({
        key, itemId: entry.itemId, unit: entry.unit, units: units.get(entry.itemId), row: rowIndex, boxName: entry.name,
        tier: tierDef.id, label: ask.label, itemType: ask.itemType, rank: ask.rank, candidates: ask.candidates
      });
    }
    if (unitBlocked.length) blockedUnits.set(unitKey, unitBlocked);
    else pending.push(...unitPending);
    answers.set(unitKey, unitAnswers);
  }
  return { pending, blocked, answers, blockedUnits };
}

/**
 * Open the boxes a request names out of these views: the pick pre-scan, every unit rolled, the prizes created and the gold
 * added in one write each, the cards posted. The held boxes are the crawler's own entries (`performNow` spends their units
 * afterwards through `spend`); a cache's single view is not held, so it passes `spend: false` and nothing is spent.
 * @param {Actor} actor the opener
 * @param {object[]} views box views (`boxViews`, or one built from a placed box)
 * @param {{ boxes?: Array<{ itemId: string, units?: number }>|null, ruleBreak?: boolean, choices?: Record<string, string> }} request
 * @param {User|null} user the requesting user
 * @param {{ sources?: object, rng?: *, floor?: number, now?: number, spend?: boolean }} [opts] `spend` false leaves the units alone
 */
export async function openBoxViews(actor, views, request, user, { sources, rng, floor, now, spend = true } = {}) {
  const ruleBreak = request?.ruleBreak === true;
  const base = { actorUuid: actor.uuid ?? '', actorName: actor.name ?? '', ruleBreak };
  const { views: chosen, caps } = requestedBoxes(views, request);
  const byId = new Map(chosen.map((view) => [view.id, view]));
  const plan = planOpenOrder(chosen, lootBoxTierRegistry(), caps);
  if (!plan.length) return { ...base, error: 'no-boxes', reveals: [] };

  const services = boxOpenServices({ actor, sources, rng, floor });
  // Read once, before any await: every row of every unit of this open sees the same party
  const party = boxPartySize(actor);
  // The first pass: nothing is rolled, created or spent until every pick is answered.
  const scan = scanChoices(actor, plan, byId, sanitizeLootBoxChoices(request?.choices), services, party);
  if (scan.pending.length) {
    for (const b of scan.blocked) {
      notify('warn', boxText('COG.LootBoxOpen.ChoiceEmptyWarn', { box: b.boxName, actor: actor.name ?? '', label: b.label || boxText('COG.LootBoxOpen.ChoiceDefaultLabel') }));
    }
    return { ...base, error: 'needs-choices', pending: scan.pending, blocked: scan.blocked, reveals: [] };
  }

  const houseTables = new Map();
  const resolved = [];
  // The dial is read once for the whole open (a steady stage: no shift)
  const dial = currentImbalance().stage;
  const lootSteps = dial.lootTierSteps ?? 0;
  for (const entry of plan) {
    const view = byId.get(entry.itemId);
    if (!view) continue;
    const unitKey = `${entry.itemId}:${entry.unit}`;
    const blocked = (scan.blockedUnits.get(unitKey) ?? []).map((label) => label || boxText('COG.LootBoxOpen.ChoiceDefaultLabel'));
    resolved.push(await resolveUnit(actor, view, entry, { services, houseTables, answers: scan.answers.get(unitKey), blocked, party, lootSteps, stage: dial }));
  }
  const openedAt = Number.isFinite(now) ? now : Date.now();
  const { creates, goldDelta, reveals } = foldPrizes(resolved, { openedAt });
  const warnings = [...new Set(resolved.flatMap((u) => u.warnings))];
  const notes = [...new Set(resolved.flatMap((u) => u.notes ?? []))];

  // Foundry does not promise to return created documents in input order, so each create carries its own id
  const nextId = typeof globalThis.foundry?.utils?.randomID === 'function'
    ? () => globalThis.foundry.utils.randomID()
    : seededIds(`${actor.uuid ?? actor.id}:${openedAt}`);
  const createIds = creates.map((data) => (data._id = nextId()));
  // A box template won as a prize is a held box on a crawler (an entry, never an item; its theme is not checked, Question 6 (c))
  const wonBoxes = canHoldLootBoxes(actor) ? creates.filter((data) => isBoxTemplate(data)) : [];
  const itemCreates = creates.filter((data) => !wonBoxes.includes(data));
  let created = [];
  if (itemCreates.length) {
    try {
      created = Array.from((await actor.createEmbeddedDocuments('Item', landItems(itemCreates), { keepId: true })) ?? []);
    } catch (err) {
      const message = boxText('COG.LootBoxOpen.CreateFailed', { error: String(err?.message ?? err) });
      console.error(`Sprinter RPG | ${message}`, err);
      notify('error', message);
      return { ...base, error: 'create-failed', reveals: [] };
    }
  }
  for (const reveal of reveals) {
    for (const prize of reveal.prizes) {
      if (prize.type !== 'item') continue;
      // A won box is no document: it names no uuid or item, so the card, the GM note and the show print it as text only
      const won = wonBoxes.includes(creates[prize.createIndex]);
      const id = createIds[prize.createIndex];
      const doc = won ? null : (created.find((d) => d?.id === id) ?? actor.items?.get(id) ?? null);
      prize.uuid = doc?.uuid ?? '';
      prize.itemId = doc?.id ?? '';
    }
  }
  if (goldDelta > 0) {
    const current = Number(actor.system?.currency?.gold) || 0;
    await actor.update({ 'system.currency.gold': current + goldDelta });
  }
  await spendUnits(actor, spend ? reveals : [], wonBoxes.map(prizeBoxEntry));
  for (const w of warnings) notify('warn', w);

  const result = { ...base, reveals, gold: goldDelta, warnings, notes, openedAt };
  const card = await postCards(actor, result, user);
  return { ...result, messageId: card?.id ?? '' };
}

const performNow = (actor, request, user, opts) => openBoxViews(actor, boxViews(actor), request, user, opts);

/**
 * GM side (the relay's apply, or a GM opener directly): pre-scan the picks, then resolve, write, spend, post the cards.
 * With a pick unanswered it returns `{ error: 'needs-choices', pending, blocked, reveals: [] }` and writes nothing.
 * @param {Actor} actor the opener
 * @param {{ boxes?: Array<{ itemId: string, units?: number }>|null, ruleBreak?: boolean, choices?: Record<string, string> }} request
 *   `boxes` null = every unopened box; `choices` the picks by `choiceKey`
 * @param {User|null} [user] the requesting user (the card's author when a player)
 * @param {{ sources?: object, rng?: *, floor?: number, now?: number }} [opts] table sources, the generator's rng and floor
 *   (tests; the relay passes none), and the open time
 * @returns {Promise<{ reveals: object[], ruleBreak: boolean, gold?: number, warnings?: string[], error?: string,
 *   pending?: object[], blocked?: object[] }>}
 */
export async function performLootBoxOpen(actor, request = {}, user = null, opts = {}) {
  if (!actor) return { error: 'no-actor', reveals: [], ruleBreak: false };
  return runKeyed(lootBoxQueueKey(actor), () => performNow(actor, request, user, opts));
}

registerRelayAction(RELAY_ACTION_LOOT_BOX_OPEN, {
  authorize: (payload, requester) => {
    const actor = resolveActorByUuid(payload?.actorUuid);
    return Boolean(actor) && userOwnsActor(actor, requester);
  },
  apply: async (payload, requester) => {
    const actor = resolveActorByUuid(payload?.actorUuid);
    if (!actor) return { error: 'no-actor', reveals: [], ruleBreak: false };
    return performLootBoxOpen(actor, {
      boxes: Array.isArray(payload?.boxes) ? payload.boxes : null,
      ruleBreak: payload?.ruleBreak === true,
      choices: sanitizeLootBoxChoices(payload?.choices)
    }, requester);
  }
});

// --- the show (7.3e: apps/loot-box-show.mjs registers itself as the player on import) ---------------------------------------------------------------------------------------------------

let showPlayer = null;

/**
 * Set the function that plays a reveal list (the Loot Box Showcase registers itself in 7.3e). Null restores the stand-in.
 * @param {((data: object, opts: { replay: boolean }) => (Promise<void>|void))|null} fn
 */
export function setLootBoxShowPlayer(fn) {
  showPlayer = typeof fn === 'function' ? fn : null;
}

/**
 * Play the show for a result (the opener) or a card's flags (Watch). With no player registered (a headless import) it
 * logs instead; the ceremony card already has the results.
 * @param {object} data a performLootBoxOpen result, or a card's `lootBoxOpen` flag
 * @param {{ replay?: boolean }} [opts]
 * @returns {Promise<boolean>} whether a show was played
 */
export async function showLootBoxReveals(data, { replay = false } = {}) {
  if (showPlayer) {
    await showPlayer(data, { replay });
    return true;
  }
  console.info(`Sprinter RPG | ${boxText('COG.LootBoxOpen.ShowNotBuilt')}`);
  return false;
}

// --- the client entry --------------------------------------------------------------------------------------------------

/** Whether any of these box views holds a row whose kind asks for a pick before the open (`apply.boxChoose`). */
export function boxesNeedChoices(views) {
  return Array.from(views ?? []).some((view) => sanitizeLootBox(view?.box).contents
    .some((row) => typeof getRowKind('boxContents', kindOf('boxContents', row))?.apply?.boxChoose === 'function'));
}

/** Pure: the picker spec for a `needs-choices` result: one entry per pending pick, grouped by box unit; one note per blocked unit. */
export function lootBoxChoicePickerSpec(actor, result, { stale = false } = {}) {
  const fallback = boxText('COG.LootBoxOpen.ChoiceDefaultLabel');
  const entries = (Array.isArray(result?.pending) ? result.pending : []).map((p) => {
    const tier = lootBoxTierDef(p.tier).label;
    const units = Math.max(1, Number(p.units) || 1);
    const group = units > 1
      ? boxText('COG.LootBoxOpen.ChoiceGroupUnit', { tier, box: p.boxName ?? '', unit: (Number(p.unit) || 0) + 1, units })
      : boxText('COG.LootBoxOpen.ChoiceGroup', { tier, box: p.boxName ?? '' });
    const hint = p.itemType === 'skill' ? boxText('COG.LootBoxOpen.ChoiceHintSkill', { rank: p.rank ?? 1 })
      : (p.itemType === 'spell' ? boxText('COG.LootBoxOpen.ChoiceHintSpell', { rank: p.rank ?? 1 }) : '');
    const candidates = (Array.isArray(p.candidates) ? p.candidates : []).map((c) => ({ value: String(c?.uuid ?? ''), label: String(c?.name || c?.uuid || '') }));
    return { key: String(p.key ?? ''), label: p.label || fallback, hint, group, candidates };
  });
  const notes = (Array.isArray(result?.blocked) ? result.blocked : [])
    .map((b) => boxText('COG.LootBoxOpen.ChoiceBlocked', { box: b.boxName ?? '', label: b.label || fallback }));
  return {
    title: boxText('COG.LootBoxOpen.ChoiceTitle'),
    intro: stale ? boxText('COG.LootBoxOpen.ChoiceStale') : boxText('COG.LootBoxOpen.ChoiceIntro', { name: actor?.name ?? '' }),
    entries,
    notes,
    confirmLabel: boxText('COG.LootBoxOpen.ChoiceOpen'),
    cancelLabel: boxText('COG.LootBoxOpen.ChoiceCancel')
  };
}

/** How many times one open shows the picker: the first list, then once more when the GM's list changed meanwhile. */
const PICKER_ROUNDS = 2;

/**
 * Send a request that may answer `needs-choices` and, for an interactive opener, show the picker and send it again with the
 * picks (a list that changed meanwhile is shown once more). The held boxes and a cache's box share it.
 * @param {Actor} actor the opener
 * @param {(body: object) => Promise<{ result?: object, failed?: object }>} ask sends one request to the GM
 * @param {object} payload the first request
 * @param {{ answers?: Record<string, string>, interactive?: boolean }} [options] `answers` the picks already known
 * @returns {Promise<{ result?: object, failed?: object }>} `failed` holds what the caller returns as is
 */
export async function askWithPicks(actor, ask, payload, { answers = {}, interactive = true } = {}) {
  let picks = answers;
  let sent = await ask(payload);
  if (sent.failed) return sent;
  let result = sent.result;
  for (let round = 0; round < PICKER_ROUNDS && result.error === 'needs-choices' && interactive; round += 1) {
    const chosen = await promptChoicePicks(lootBoxChoicePickerSpec(actor, result, { stale: round > 0 }));
    if (!chosen) return { failed: { error: 'cancelled' } };
    picks = sanitizeLootBoxChoices({ ...picks, ...chosen });
    sent = await ask({ ...payload, choices: picks });
    if (sent.failed) return sent;
    result = sent.result;
  }
  return { result };
}

/**
 * Open loot boxes: the safe-room check (a Rule Break confirm when not in one), the relay to the GM, then the show. When the
 * GM answers `needs-choices`, an interactive open shows the picker and asks again with the picks (cancel ends the open
 * with nothing spent); a list that changed meanwhile is shown once more. A non-interactive open returns the
 * `needs-choices` result.
 * @param {Actor} actor the opener
 * @param {string[]|null} [ids] the entry ids of the held boxes to open (the GM's per-box open); null = every held box (the
 *   "Open loot boxes" button)
 * @param {{ scene?: object|null, interactive?: boolean, ruleBreak?: boolean, show?: boolean,
 *   choices?: Record<string, string>|null }} [options]
 *   `scene`: the scene to judge (default: the crawler's token's); `ruleBreak`: already confirmed; `choices`: headless picks by `choiceKey`
 * @returns {Promise<object>} the GM's result (`reveals`, `ruleBreak`, `gold`), or `{ error }` (`needs-choices` with
 *   `pending` and `blocked`)
 */
export async function openLootBoxes(actor, ids = null, { scene, interactive = true, ruleBreak = false, show = true, choices = null } = {}) {
  if (!actor) return { error: 'no-actor' };
  if (ids && refuseNamedBoxes()) return { error: 'open-all-only' }; // players open every box at once
  const wanted = ids ? new Set(Array.from(ids, String)) : null;
  const boxes = boxViews(actor).filter((view) => unitsOfView(view) > 0 && (!wanted || wanted.has(view.id)));
  if (!boxes.length) {
    notify('info', boxText('COG.LootBoxOpen.NoBoxes', { name: actor.name ?? '' }));
    return { error: 'no-boxes' };
  }
  let broke = ruleBreak === true;
  const where = { scene: scene !== undefined ? scene : findCrawlerScene(actor) };
  if (!broke && !isInSafeRoom(actor, where)) {
    const verdict = await confirmRuleBreak({
      title: boxText('COG.LootBoxOpen.NotSafeTitle'),
      message: boxText('COG.LootBoxOpen.NotSafeMessage', { name: actor.name ?? '' }),
      options: { interactive }
    });
    if (!verdict.confirmed) return { error: 'cancelled', refusal: verdict.refusal };
    broke = true;
  }
  const payload = { actorUuid: actor.uuid, boxes: boxes.map((view) => ({ itemId: view.id, units: unitsOfView(view) })), ruleBreak: broke };
  const answers = sanitizeLootBoxChoices(choices);
  if (boxesNeedChoices(boxes)) payload.choices = answers;
  const ask = async (body) => {
    const reply = await requestRelay(RELAY_ACTION_LOOT_BOX_OPEN, body);
    if (reply?.ok) return { result: reply.result ?? {} };
    if (!isNoGmReason(reply?.reason)) notify('warn', boxText('COG.LootBoxOpen.Refused'));
    return { failed: { error: reply?.reason ?? 'error' } };
  };
  const sent = await askWithPicks(actor, ask, payload, { answers, interactive });
  if (sent.failed) return sent.failed;
  const { result } = sent;
  if (result.error) {
    if (result.error === 'no-boxes') notify('info', boxText('COG.LootBoxOpen.NoBoxes', { name: actor.name ?? '' }));
    return result;
  }
  if (show) await showLootBoxReveals(result);
  return result;
}
