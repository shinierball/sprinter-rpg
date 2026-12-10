/**
 * src/data/workbench/mob-spec-from-actor.mjs
 * "Start from" any mob (Question 5128 (b)): a pure, lossy reader of a mob document's creation data (a world mob, a compendium mob,
 * a Sourcery canon mob) into the Mob Creator's spec, for a copy into a NEW draft. The source is never written and no mob is ever
 * reopened (Principle 3's one reader). What a creator spec cannot hold is named in `leftBehind`; the attacks come over as held
 * attack items (`spec.items`), not as attack cards, so the copy keeps every field of them.
 */
import { MOB_SPEC_TAGS, TIER_TAG_PREFIX, bossTierFromTags } from '../mob-creation-rules.mjs';
import { MOB_STATS } from '../mob-creator/draft.mjs';

/** What a copy leaves behind, by id (the status line words each: `COG.Workbench.Mob.LeftBehind.<id>`). */
const MOB_LEFT_BEHIND = Object.freeze({
  hpPerBar: 'hpPerBar',
  treasure: 'treasure',
  special: 'special',
  token: 'token',
  picture: 'picture'
});

/** The picture a compiled mob gets when its spec names none: not a picture worth reporting as left behind. */
const DEFAULT_MOB_IMG = 'icons/svg/skull.svg';

const isPlain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const whole = (value) => (Number.isFinite(Number(value)) && value !== '' && value !== null ? Math.trunc(Number(value)) : null);
const words = (value) => String(value ?? '').trim();

/** A trophy row (the creator's typed row) from a `loot` item. */
function lootRow(item) {
  const system = item.system ?? {};
  const row = {
    name: String(item.name ?? ''),
    quantity: whole(system.quantity) ?? 1,
    ...(system.lootType ? { lootType: String(system.lootType) } : {}),
    value: Number(system.value) || 0,
    description: String(system.description ?? ''),
    notes: String(system.notes ?? ''),
    tags: Array.from(system.tags ?? [])
  };
  if (item.img) row.img = item.img;
  return row;
}

/**
 * Read a mob document's creation data into a creator spec.
 * @param {object} data a mob's creation data or `toObject()` (`name`, `img`, `system`, `items`)
 * @returns {{ spec: object, leftBehind: string[] }|null} null when `data` is not a mob. `spec` is what `new MobDraft(spec)` takes (no `_id`, `type`
 *   or flags); `leftBehind` lists `MOB_LEFT_BEHIND` ids for what the mob had and the spec cannot hold
 */
export function mobSpecFromActor(data) {
  if (data?.type !== 'mob' || !isPlain(data.system)) return null;
  const { system } = data;
  const attributes = system.attributes ?? {};
  const details = system.details ?? {};
  const tags = Array.from(system.tags ?? []).map(String);
  const found = bossTierFromTags(tags);
  const bossTier = found === 'none' ? '' : found;
  const tierTag = `${TIER_TAG_PREFIX}${bossTier}`;
  const kept = tags.filter((tag) => {
    const id = tag.toLowerCase();
    return !(bossTier && id === tierTag) && !Object.values(MOB_SPEC_TAGS).slice(1).includes(id);
  });
  const bars = whole(attributes.hp?.bars);
  const evadeBase = whole(attributes.evadeBase);
  const surpriseBase = whole(attributes.surpriseBase);
  const items = Array.from(data.items ?? []).filter(isPlain);
  const spec = {
    name: words(data.name),
    level: whole(details.level) ?? 1,
    designFloor: whole(details.designFloor) ?? whole(String(details.floor ?? '').replace(/\D/g, '')) ?? 1,
    ...(bossTier ? { bossTier } : {}),
    isUnique: tags.includes(MOB_SPEC_TAGS.unique),
    isMinion: tags.includes(MOB_SPEC_TAGS.minion),
    isSummoned: tags.includes(MOB_SPEC_TAGS.summoned),
    tags: kept,
    size: attributes.size,
    creatureType: String(details.creatureType ?? ''),
    abilities: Object.fromEntries(MOB_STATS.map((stat) => [stat, whole(system.abilities?.[stat]?.value) ?? 1])),
    ...(bars > 0 ? { bars } : {}),
    ...(evadeBase !== null ? { evadeBase } : {}),
    ...(surpriseBase !== null ? { surpriseBase } : {}),
    dr: whole(attributes.dr?.armor) ?? 0,
    move: whole(attributes.speed?.move) ?? undefined,
    step: whole(attributes.speed?.step) ?? undefined,
    mana: whole(attributes.mana?.max) ?? 0,
    description: String(details.description ?? ''),
    aiDescription: String(details.aiDescription ?? ''),
    notes: String(details.notes ?? ''),
    // Attacks come over as held attack items (every field kept); trophies as the creator's typed rows; the rest as held items.
    attacks: [],
    loot: items.filter((item) => item.type === 'loot').map(lootRow),
    items: items.filter((item) => item.type !== 'loot').map((item) => {
      const copy = structuredClone(item);
      delete copy._id;
      return copy;
    })
  };
  const leftBehind = [];
  if (Number(attributes.hp?.hpPerBar) > 0) leftBehind.push(MOB_LEFT_BEHIND.hpPerBar);
  if (words(attributes.treasure)) leftBehind.push(MOB_LEFT_BEHIND.treasure);
  if (words(details.special)) leftBehind.push(MOB_LEFT_BEHIND.special);
  if (isPlain(data.prototypeToken) && Object.keys(data.prototypeToken).length) leftBehind.push(MOB_LEFT_BEHIND.token);
  if (words(data.img) && data.img !== DEFAULT_MOB_IMG) leftBehind.push(MOB_LEFT_BEHIND.picture);
  return { spec, leftBehind };
}
