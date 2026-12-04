/**
 * Class companions: the pure half of a class that grants a pet or a mount (the Shepherd's Friendly pet, the Cavalier's
 * Bonded mount; core pp. 150, 156, 228-229). A starting-items entry of item type `actor:pet` or `actor:mount` names a template
 * pet; the template is read as a seed for the pet builder, the rider's size and the player's choices are applied, and the
 * result is an ordinary `buildPetPayload` spec, so a companion is built the way the Create Pet modal and the pack build one
 * (Directive 4). Nothing here reads a companion back (Principle 3) or touches a document.
 */
import { firstScalar, proseText, toStringList } from '../utils/first-scalar.mjs';
import { withStartingItemOf } from '../utils/character/race-class-flags.mjs';
import { BASE_MOUNT, BASE_PET, mountSizeFor } from './rules/pet-rules.mjs';
import { getSizeInfo, sanitizeSizeId } from './sizes.mjs';
import { chooseCreatureType } from './mob-creator/draft.mjs';

const STATS = Object.freeze(['str', 'int', 'con', 'dex', 'cha']);
const COMPANION_ITEM_TYPE_PREFIX = 'actor:';
const MOUNT_ITEM_TYPE = 'actor:mount';
const TRAMPLE_TAG = 'rule.trample';
const IDENTITY_TAG_PREFIX = 'id.';

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Whether a starting-items entry gives a companion (`actor:pet` or `actor:mount`) rather than an item. */
export function isCompanionEntry(entry) {
  return typeof entry?.itemType === 'string' && entry.itemType.startsWith(COMPANION_ITEM_TYPE_PREFIX);
}

/** `'mount'` for an `actor:mount` entry, else `'pet'`. */
export function companionKind(entry) {
  return entry?.itemType === MOUNT_ITEM_TYPE ? 'mount' : 'pet';
}

const itemTags = (item) => toStringList(item?.system?.tags);

/**
 * A builder spec seeded from a template pet (an Actor or its plain data): the keys the builder reads and nothing else.
 * A Move is kept only when it is not the builder's own for that kind and size, so a base Move is worked out again from a
 * size the player chooses and an authored one survives. The template's `id.*` identity tags stay on the template. The
 * embedded items become `attacks`, `trample` and `gear` entries, without their ids.
 * @param {object} template a pet Actor or `toObject()` of one
 * @returns {object} a spec for `buildPetPayload`
 */
export function petSpecOfTemplate(template) {
  const data = typeof template?.toObject === 'function' ? template.toObject() : (isObject(template) ? template : {});
  const system = isObject(data.system) ? data.system : {};
  const details = isObject(system.details) ? system.details : {};
  const isMount = details.isMount === true;
  const size = getSizeInfo(system.attributes?.size).id;
  const spec = {
    name: proseText(data.name),
    ...(data.img ? { img: String(data.img) } : {}),
    isMount,
    size,
    attitude: details.attitude,
    origin: details.origin,
    creatureType: String(firstScalar(details.creatureType, '')).trim(),
    tags: toStringList(system.tags).filter((t) => !t.startsWith(IDENTITY_TAG_PREFIX)),
    stats: {},
    notes: proseText(details.notes)
  };
  for (const stat of STATS) {
    const value = Number(system.abilities?.[stat]?.value);
    if (Number.isFinite(value)) spec.stats[stat] = value;
  }
  const dr = Number(system.attributes?.dr?.armor);
  if (Number.isFinite(dr) && dr > 0) spec.dr = dr;
  const move = Number(system.attributes?.speed?.move);
  const baseMove = isMount ? BASE_MOUNT.move : BASE_PET.moveBase + getSizeInfo(size).size;
  if (Number.isFinite(move) && move !== baseMove) spec.move = move;

  const attacks = [];
  const gear = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item?.type === 'gear') {
      gear.push({ name: item.name, slot: item.system?.slot, drBonus: item.system?.drBonus, ...(item.system?.notes ? { notes: item.system.notes } : {}) });
    } else if (item?.type === 'skill' && itemTags(item).includes(TRAMPLE_TAG)) {
      spec.trample = true;
    } else if (item?.type === 'skill' && itemTags(item).includes('weaponClass.natural')) {
      const base = isObject(item.system?.baseDamage) ? item.system.baseDamage : {};
      attacks.push({ name: item.name, stat: base.stat === 'none' ? item.system?.stat : (base.stat || item.system?.stat), damageDice: base.dice, damageType: base.damageType });
    }
  }
  if (attacks.length) spec.attacks = attacks;
  if (gear.length) spec.gear = gear;
  return spec;
}

/**
 * The spec a class companion is built from: the template's seed with the player's choices and the rider's size applied.
 * A mount is one size above its rider unless the player chose a size; a pet keeps the template's size unless chosen. Choices
 * are sanitised here (Principle 4): `name` and `img` text, `creatureType` a registered `creature.*` tag id or `other`, `size` a
 * size id.
 * @param {object} templateSpec the result of `petSpecOfTemplate`
 * @param {{ kind?: 'pet'|'mount', riderSize?: *, crawlerId?: string, sourceKey?: string, choices?: object }} [options]
 * @returns {object} a spec for `buildPetPayload`
 */
export function companionSpec(templateSpec, { kind = 'pet', riderSize, crawlerId = '', sourceKey = '', choices = {} } = {}) {
  const spec = structuredClone(isObject(templateSpec) ? templateSpec : {});
  const picks = isObject(choices) ? choices : {};
  spec.isMount = kind === 'mount';
  if (!Array.isArray(spec.tags)) spec.tags = [];
  const name = proseText(picks.name);
  if (name) spec.name = name;
  const img = String(firstScalar(picks.img, '')).trim();
  if (img) spec.img = img;
  const creatureType = String(firstScalar(picks.creatureType, '')).trim();
  if (creatureType) chooseCreatureType(spec, creatureType);
  const chosenSize = sanitizeSizeId(picks.size);
  if (chosenSize) {
    const info = getSizeInfo(chosenSize);
    spec.size = info.id;
  }
  else if (spec.isMount) spec.size = mountSizeFor(riderSize);
  spec.ownerId = String(firstScalar(crawlerId, '')).trim();
  if (sourceKey) spec.flags = withStartingItemOf(spec, sourceKey).flags;
  return spec;
}

/**
 * The reasons a companion for this rider breaks the rules (Directive 2: a Rule Break to confirm, never a block): a mount is at
 * least one size larger than its rider (core p. 232).
 * @param {{ size?: * }} spec
 * @param {{ kind?: 'pet'|'mount', riderSize?: * }} [options]
 * @returns {string[]}
 */
export function companionRuleBreaks(spec, { kind = 'pet', riderSize } = {}) {
  if (kind !== 'mount') return [];
  const mount = getSizeInfo(spec?.size ?? BASE_MOUNT.size).size;
  return mount > getSizeInfo(riderSize).size ? [] : ['A mount is at least one size larger than its rider'];
}
