/**
 * Recording that a reader has seen a Skill-gated recipe: the book sheet reports the recipes its reader meets the gate of
 * (`recipeView(...).recordSeen`), and this module writes the reader's uuid into the recipe's `visibility.seenBy`, so the
 * crawler keeps seeing the recipe after losing the Skill. The write is a background one: it is queued from a render,
 * flushed after a pause, made directly when the user owns the book, and otherwise asked of the active GM through the GM
 * relay, which judges the gate again on its own side. With no GM connected a book the user does not own is skipped
 * without a word.
 */
import { dispatchRelay, getActiveGM, registerRelayAction } from '../../utils/gm-relay.mjs';
import { recipeKeyOf } from '../../utils/crafting/recipe-book.mjs';
import { recipeView } from '../../utils/crafting/recipe-visibility.mjs';
import { requirementSubject } from '../../utils/character/requirements.mjs';
import { addRecipeSeen } from './recipe-books.mjs';

/** The GM relay action that records readers on a book the requester does not own. */
const RECIPE_SEEN_RELAY = 'recipeSeen';

/** How long a render's entries wait for more before they are written (milliseconds). */
const SEEN_FLUSH_MS = 1000;

/** Queued entries by `${book.uuid}|${key}|${reader.uuid}`, so a repeat render adds nothing. */
const queue = new Map();
let timer = null;

const resolve = (uuid) => (typeof uuid === 'string' && uuid ? globalThis.fromUuidSync?.(uuid) ?? null : null);

/** The stored recipes of a resolved book, or null when it is not a book. */
const recipesOf = (book) => {
  const recipes = book?.toObject?.()?.system?.book?.recipes;
  return Array.isArray(recipes) ? recipes : null;
};

const entriesOf = (payload) => (Array.isArray(payload?.entries) ? payload.entries : []);

registerRelayAction(RECIPE_SEEN_RELAY, {
  authorize(payload, user) {
    const entries = entriesOf(payload);
    if (!entries.length || !recipesOf(resolve(payload?.bookUuid))) return false;
    return entries.every(({ actorUuid }) => {
      const actor = resolve(actorUuid);
      return Boolean(actor && (user?.isGM || actor.testUserPermission?.(user, 'OWNER')));
    });
  },
  async apply(payload) {
    const book = resolve(payload?.bookUuid);
    const recipes = recipesOf(book);
    if (!recipes) return false;
    // Judged fresh on this client: the recipe must exist, be shown to a player, be gated, be met by the reader, and not already list them
    const kept = [];
    for (const { key, actorUuid } of entriesOf(payload)) {
      const index = recipes.findIndex((r, i) => recipeKeyOf(r, i) === key);
      const reader = resolve(actorUuid);
      if (index < 0 || !reader) continue;
      if (recipeView(recipes[index], { reader, readers: requirementSubject(reader) }).recordSeen) kept.push({ key, actorUuid });
    }
    return kept.length ? addRecipeSeen(book, kept) : false;
  }
});

/** Send each book's queued entries: directly for an owner, else through the active GM; silently dropped with no GM. */
async function flush() {
  timer = null;
  const byBook = new Map();
  for (const { book, key, actorUuid } of queue.values()) {
    if (!byBook.has(book.uuid)) byBook.set(book.uuid, { book, entries: [] });
    byBook.get(book.uuid).entries.push({ key, actorUuid });
  }
  queue.clear();
  for (const { book, entries } of byBook.values()) {
    const payload = { bookUuid: book.uuid, entries };
    try {
      if (book.isOwner) await dispatchRelay(RECIPE_SEEN_RELAY, payload, { direct: true });
      else if (getActiveGM()) await dispatchRelay(RECIPE_SEEN_RELAY, payload);
    } catch (err) {
      console.warn('Sprinter RPG | Could not record a seen recipe:', err);
    }
  }
}

/**
 * Queue the recipes a reader meets the gate of, to be recorded after a pause. Call it from a render (never from preparing
 * the context). Does nothing for a GM, with no reader, or for a reader the user does not own.
 * @param {object} book the recipe book Item
 * @param {string[]} keys recipe keys (`recordSeen` of the book context)
 * @param {object|null} reader the viewing user's character
 */
export function noteRecipesSeen(book, keys, reader) {
  if (globalThis.game?.user?.isGM || !reader?.uuid || !reader.isOwner || !book?.uuid || !Array.isArray(keys) || !keys.length) return;
  for (const key of keys) queue.set(`${book.uuid}|${key}|${reader.uuid}`, { book, key, actorUuid: reader.uuid });
  if (timer) clearTimeout(timer);
  timer = setTimeout(flush, SEEN_FLUSH_MS);
}
