/**
 * src/sourcery/sync-mobs.mjs
 * After an import: bring the mobs already in the world up to the compendium's version. The book's numbers, text, traits
 * and attacks are written; the mob's name, picture, current HP, gold, running effects and items that are not the book's stay.
 * The plan is pure; `updateWorldMob` writes it to the world actor and to its unlinked tokens.
 */
import { bookContentUpdate } from '../data/sync-book-content.mjs';
import { deepEqual } from '../utils/migrations/migrate-tree.mjs';
import { getPath, setPath } from '../utils/set-path.mjs';

/** The stored mob fields the book supplies, with the word the list shows for each. What is not here is play or derived. */
const BOOK_FIELDS = Object.freeze({
  ...Object.fromEntries(['str', 'int', 'con', 'dex', 'cha'].map(stat => [`abilities.${stat}`, 'Stats'])),
  'attributes.dr.armor': 'DR',
  'attributes.hp.bars': 'Health Bars',
  'attributes.hp.hpPerBar': 'Health Bars',
  'attributes.mana.max': 'Mana',
  'attributes.speed': 'Movement',
  'attributes.evadeBase': 'Evade',
  'attributes.surpriseBase': 'Surprise',
  'attributes.size': 'size',
  'attributes.limbs': 'limbs',
  'attributes.treasure': 'treasure',
  'attributes.xp': 'XP',
  'details.level': 'level',
  'details.designFloor': 'Floor',
  'details.floor': 'Floor',
  'details.creatureType': 'creature type',
  'details.description': 'text',
  'details.aiDescription': 'text',
  'details.notes': 'text',
  'details.special': 'text',
  tags: 'tags'
});

/** The item types a mob gets back when it lacks one of the book's. Loot and gear may have been taken on purpose. */
const GIVEN_TYPES = new Set(['attack', 'spell', 'skill', 'buff', 'debuff']);

const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const sourceOf = doc => doc?.toObject?.() ?? doc;

/** A Stat is its unenhanced score: the stored `value` beside it is only a copy that a worn item may have moved. */
const comparable = (path, value) => (path.startsWith('abilities.') ? (value?.unenhanced ?? value?.value) : value);

/** The leaves of `wanted` that `current` does not already hold (undefined when it holds them all). */
function changedLeaves(wanted, current) {
  if (!isRecord(wanted) || !isRecord(current)) return deepEqual(wanted, current) ? undefined : wanted;
  const out = {};
  for (const [key, value] of Object.entries(wanted)) {
    const changed = changedLeaves(value, current[key]);
    if (changed !== undefined) out[key] = changed;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The owned copy of a book item: the same id (an import keeps them), else the same type and identifier. */
function ownedCopy(items, bookItem) {
  const identifier = bookItem.system?.identifier;
  return items.find(i => i._id === bookItem._id && i.type === bookItem.type)
    ?? (identifier ? items.find(i => i.type === bookItem.type && i.system?.identifier === identifier) : undefined);
}

/**
 * What brings a mob to the book's version.
 * @param {object} mob the world mob or a token's actor (document or data)
 * @param {object} book the compendium's document (document or data)
 * @returns {{ system: object, itemUpdates: object[], itemCreates: object[], changes: string[] }|null} null when nothing differs;
 *   `changes`: plain words for the list (item names among them: escape before showing)
 */
export function planMobUpdate(mob, book) {
  const own = sourceOf(mob);
  const from = sourceOf(book);
  const system = {};
  const words = new Set();
  for (const [path, word] of Object.entries(BOOK_FIELDS)) {
    const value = getPath(from.system, path);
    if (value === undefined || deepEqual(comparable(path, value), comparable(path, getPath(own.system, path)))) continue;
    setPath(system, path, structuredClone(value));
    words.add(word);
  }
  const itemUpdates = [];
  const itemCreates = [];
  const changed = [];
  for (const bookItem of from.items ?? []) {
    const copy = ownedCopy(own.items ?? [], bookItem);
    if (!copy) {
      if (GIVEN_TYPES.has(bookItem.type)) itemCreates.push(structuredClone(bookItem));
      continue;
    }
    const diff = changedLeaves(bookContentUpdate(copy, bookItem, bookItem.type), { name: copy.name, img: copy.img, system: copy.system });
    if (!diff) continue;
    itemUpdates.push({ _id: copy._id, ...diff });
    changed.push(bookItem.name);
  }
  if (!words.size && !itemUpdates.length && !itemCreates.length) return null;
  return {
    system, itemUpdates, itemCreates,
    changes: [...words, ...changed, ...itemCreates.map(i => `new: ${i.name}`)]
  };
}

/** The unlinked tokens of a world actor, on every scene. */
function unlinkedTokensOf(actor, scenes) {
  return [...scenes].flatMap(scene => [...scene.tokens].filter(t => !t.actorLink && t.actorId === actor.id && t.actor));
}

/**
 * The world mobs that came from the given compendium and differ from it.
 * @param {Iterable<object>} actors the world's actors
 * @param {object[]} books the compendium's mobs
 * @param {{ packId: string, scenes?: Iterable<object> }} world
 * @returns {{ actor: object, book: object, changes: string[], tokens: number }[]} in name order
 */
export function outdatedMobs(actors, books, { packId, scenes = [] }) {
  const byUuid = new Map(books.map(book => [`Compendium.${packId}.Actor.${book._id}`, book]));
  const out = [];
  for (const actor of actors) {
    const book = byUuid.get(actor._stats?.compendiumSource);
    const plan = book && actor.type === book.type ? planMobUpdate(actor, book) : null;
    if (plan) out.push({ actor, book, changes: plan.changes, tokens: unlinkedTokensOf(actor, scenes).length });
  }
  return out.sort((a, b) => String(a.actor.name).localeCompare(String(b.actor.name)));
}

const hpOf = actor => ({ value: Number(actor.system?.attributes?.hp?.value), max: Number(actor.system?.attributes?.hp?.max) });

/** Under a new maximum an unhurt mob stays unhurt, and a hurt one keeps its HP, never above the maximum. */
async function settleHp(actor, before) {
  const { value, max } = hpOf(actor);
  if (max === before.max) return;
  if (before.value >= before.max ? value !== max : value > max) await actor.update({ 'system.attributes.hp.value': max });
}

async function writePlan(actor, plan, { create }) {
  // The book's content, not the GM's hand edit: it must not mark the copy as homebrew
  const options = { cogAuthorship: false };
  if (Object.keys(plan.system).length) await actor.update({ system: plan.system }, options);
  if (plan.itemUpdates.length) await actor.updateEmbeddedDocuments('Item', plan.itemUpdates, options);
  if (create && plan.itemCreates.length) await actor.createEmbeddedDocuments('Item', plan.itemCreates, { ...options, keepId: true });
}

/**
 * Write the book's version onto a world mob, then onto what its unlinked tokens hold of their own (the rest they read from
 * the mob). A token never gets an item made: one it lacks was deleted on that token.
 * @param {object} actor
 * @param {object} book
 * @param {{ scenes?: Iterable<object> }} [world]
 */
export async function updateWorldMob(actor, book, { scenes = [] } = {}) {
  const tokens = unlinkedTokensOf(actor, scenes).map(token => ({ token, hp: hpOf(token.actor) }));
  const hp = hpOf(actor);
  const plan = planMobUpdate(actor, book);
  if (plan) await writePlan(actor, plan, { create: true });
  await settleHp(actor, hp);
  for (const { token, hp: tokenHp } of tokens) {
    const own = planMobUpdate(token.actor, book);
    if (own) await writePlan(token.actor, own, { create: false });
    await settleHp(token.actor, tokenHp);
  }
}
