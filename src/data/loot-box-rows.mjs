/**
 * Defensive sanitizing of the two loot box arrays a builder, an import or a sheet may hand over (7.3a): a loot item's
 * `system.box` and an achievement's `system.rewardBoxes`. Tier input arrives as an array or a comma string (CONTRIBUTING
 * §4), quantities as text, rows as non-objects. A row of an unregistered kind is kept (never lose content) with a warning;
 * the open engine skips it later. Pure of Foundry globals; reads the tier and row-kind registries only.
 */

import { firstScalar } from '../utils/first-scalar.mjs';
import { getRowKind } from '../utils/row-kinds.mjs';
import { cleanTagQuery } from '../utils/tag/tag-query.mjs';
import { cleanLootBoxKind } from './loot-box-kinds.mjs';
import { DEFAULT_LOOT_BOX_IMG, resolveLootBoxTier } from './loot-box-tiers.mjs';

/** What a `table` row's rolled rows may become: a skill potion of a custom Skill, or a placeholder loot item ('' = as printed). */
export const BOX_TABLE_AS = Object.freeze(['skillPotion', 'item']);

const isPlain =(v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Text: an array gives its first entry, trimmed. Commas stay (names may contain them). */
function text(raw) {
  let val = raw ?? '';
  if (Array.isArray(val)) val = val[0] ?? '';
  return typeof val === 'string' ? val.trim() : (typeof val === 'number' ? String(val) : '');
}

/** A whole number from a number, a numeric string or the first entry of an array; null when it is none of those. */
function whole(raw) {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (val === null || val === undefined || val === '') return null;
  const n = Number(firstScalar(val));
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** A tier id: the first scalar, lower-cased and resolved to a registered id (unknown reads as bronze). */
const tierOf = (raw) => resolveLootBoxTier(raw);

/**
 * One prize row, every field present and typed.
 * @param {*} raw
 * @param {(path: string, message: string) => void} [warn]
 * @param {string} [path]
 * @returns {object|null} null when the row is not an object
 */
export function sanitizeBoxRow(raw, warn = () => {}, path = 'row') {
  if (!isPlain(raw)) {
    warn(path, 'a box row must be an object; skipped');
    return null;
  }
  const kind = text(firstScalar(raw.kind)) || 'item';
  if (!getRowKind('boxContents', kind)) warn(`${path}.kind`, `unknown box row kind "${kind}"; kept, but opening skips it`);
  const quantity = whole(raw.quantity);
  const rank = whole(raw.rank);
  let tier = '';
  if (text(firstScalar(raw.tier))) {
    tier = tierOf(raw.tier);
    if (tier !== text(firstScalar(raw.tier)).toLowerCase()) warn(`${path}.tier`, `unknown tier "${text(firstScalar(raw.tier))}"; read as ${tier}`);
  }
  const query = cleanTagQuery(raw.query);
  if (kind === 'choice' && !query.all.length && !query.any.length) warn(`${path}.query`, 'a choice row needs at least one tag to pick from; kept, but it offers nothing');
  const partyMin = Math.max(0, whole(raw.partyMin) ?? 0);
  const partyMax = Math.max(0, whole(raw.partyMax) ?? 0);
  if (partyMin && partyMax && partyMin > partyMax) warn(`${path}.partyMin`, `party from ${partyMin} is above party to ${partyMax}; kept as written, the row never counts`);
  return {
    kind,
    uuid: text(raw.uuid),
    identifier: text(raw.identifier),
    itemType: text(raw.itemType),
    name: text(raw.name),
    img: text(raw.img),
    quantity: quantity === null ? 1 : Math.max(1, quantity),
    formula: text(raw.formula),
    tableKey: text(raw.tableKey),
    rank: rank === null ? null : Math.max(1, rank),
    generator: text(firstScalar(raw.generator)),
    tier,
    query,
    as: BOX_TABLE_AS.includes(text(firstScalar(raw.as))) ? text(firstScalar(raw.as)) : '',
    times: text(raw.times),
    partyMin,
    partyMax,
    label: text(raw.label)
  };
}

/** The formula a new gold prize row starts with (the box bench's "Add gold"). */
export const GOLD_PRIZE_START_FORMULA = '10';

/** A blank prize row of `kind`, every field typed. */
export function blankBoxRow(kind, extra = {}) {
  return sanitizeBoxRow({ kind, ...extra });
}

/** Whether a row counts for a party of `size` crawlers (`partyMin` / `partyMax`, 0 = no bound). */
export function inPartyBand(row, size) {
  return (!row?.partyMin || size >= row.partyMin) && (!row?.partyMax || size <= row.partyMax);
}

/** Whether any of these rows carries a party bound. */
export function hasPartyBand(rows) {
  return (rows ?? []).some((row) => Boolean(row?.partyMin || row?.partyMax));
}

/**
 * The prize rows of a box. Not an array reads as empty (with a warning); a row that is not an object is dropped.
 * @param {*} raw
 * @param {(path: string, message: string) => void} [warn]
 * @param {string} [path]
 */
function sanitizeBoxContents(raw, warn = () => {}, path = 'contents') {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    warn(path, 'contents must be an array; treated as empty');
    return [];
  }
  return raw.map((row, i) => sanitizeBoxRow(row, warn, `${path}[${i}]`)).filter(Boolean);
}

/**
 * A loot item's `system.box`: tier resolved, contents sanitized, `whenEmpty` '' or 'keep'.
 * @param {*} raw
 * @param {(path: string, message: string) => void} [warn]
 * @param {string} [path]
 */
export function sanitizeLootBox(raw, warn = () => {}, path = 'box') {
  const box = isPlain(raw) ? raw : {};
  const whenEmpty = text(box.whenEmpty);
  if (whenEmpty && whenEmpty !== 'keep') warn(`${path}.whenEmpty`, `whenEmpty "${whenEmpty}" is not "keep"; read as the tier's default contents`);
  return {
    tier: tierOf(box.tier),
    kind: cleanLootBoxKind(box.kind),
    contents: sanitizeBoxContents(box.contents, warn, `${path}.contents`),
    whenEmpty: whenEmpty === 'keep' ? 'keep' : ''
  };
}

/**
 * An achievement's `system.rewardBoxes[]`: tier resolved, quantity at least 1, template pointers kept as text, `whenEmpty` '' or 'keep'.
 * @param {*} raw
 * @param {(path: string, message: string) => void} [warn]
 * @param {string} [path]
 */
export function sanitizeRewardBoxes(raw, warn = () => {}, path = 'rewardBoxes') {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    warn(path, 'rewardBoxes must be an array; treated as empty');
    return [];
  }
  const out = [];
  raw.forEach((row, i) => {
    if (!isPlain(row)) {
      warn(`${path}[${i}]`, 'a reward box must be an object; skipped');
      return;
    }
    const quantity = whole(row.quantity);
    out.push({
      tier: tierOf(row.tier),
      kind: cleanLootBoxKind(row.kind),
      quantity: quantity === null ? 1 : Math.max(1, quantity),
      uuid: text(row.uuid),
      identifier: text(row.identifier),
      name: text(row.name),
      whenEmpty: text(firstScalar(row.whenEmpty)) === 'keep' ? 'keep' : ''
    });
  });
  return out;
}

/** The length of an entry id: Foundry's document id length, which a loot box pick key expects. */
const LOOT_BOX_ID_LENGTH = 16;
const ID_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** A fresh entry id: Foundry's random id (16 letters and digits), with a Math.random stand-in where Foundry is not loaded. */
export function newLootBoxId() {
  return globalThis.foundry?.utils?.randomID?.(LOOT_BOX_ID_LENGTH)
    ?? Array.from({ length: LOOT_BOX_ID_LENGTH }, () => ID_CHARACTERS[Math.floor(Math.random() * ID_CHARACTERS.length)]).join('');
}

/**
 * One entry of a crawler's `system.lootBoxes[]`: the prize fields through `sanitizeLootBox`, text trimmed, `quantity` at
 * least 1, the icon the default one when it names none. A blank or missing `id` gets a fresh one.
 * @param {*} raw
 * @param {(path: string, message: string) => void} [warn]
 * @param {string} [path]
 * @returns {object|null} null when the entry is not an object
 */
export function sanitizeLootBoxEntry(raw, warn = () => {}, path = 'lootBox') {
  if (!isPlain(raw)) {
    warn(path, 'a loot box entry must be an object; skipped');
    return null;
  }
  const quantity = whole(raw.quantity);
  return {
    id: text(raw.id) || newLootBoxId(),
    name: text(raw.name),
    img: text(raw.img) || DEFAULT_LOOT_BOX_IMG,
    identifier: text(raw.identifier),
    template: text(raw.template),
    ...sanitizeLootBox(raw, warn, path),
    quantity: quantity === null ? 1 : Math.max(1, quantity),
    description: typeof raw.description === 'string' ? raw.description : '',
    awardedBy: text(raw.awardedBy)
  };
}

/**
 * `system.lootBoxes`: not an array reads as empty (with a warning), a junk entry is dropped, and an entry whose id an
 * earlier entry already uses gets a fresh one (ids are the lookup key).
 * @param {*} raw
 * @param {(path: string, message: string) => void} [warn]
 * @param {string} [path]
 * @returns {object[]}
 */
export function sanitizeLootBoxEntries(raw, warn = () => {}, path = 'lootBoxes') {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    warn(path, 'lootBoxes must be an array; treated as empty');
    return [];
  }
  const seen = new Set();
  const out = [];
  raw.forEach((row, i) => {
    const entry = sanitizeLootBoxEntry(row, warn, `${path}[${i}]`);
    if (!entry) return;
    if (seen.has(entry.id)) {
      warn(`${path}[${i}].id`, `id "${entry.id}" is already used; given a new one`);
      entry.id = newLootBoxId();
    }
    seen.add(entry.id);
    out.push(entry);
  });
  return out;
}
