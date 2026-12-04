/**
 * Sprinter RPG: the key a recipe book's windows share. A stored book has its uuid; an item-builder draft book has none
 * and every draft's `id` is `item-draft`, so each draft object gets its own key. The Recipe window and the recipe creator
 * both build their window ids from it.
 */
const draftKeys = new WeakMap();
let draftCount = 0;

const NO_BOOK_KEY = 'no-book';

/**
 * @param {object|null} book an Item or an item-builder draft
 * @returns {string}
 */
export function bookKey(book) {
  if (!book || typeof book !== 'object') return NO_BOOK_KEY;
  if (book.uuid) return String(book.uuid);
  if (!draftKeys.has(book)) draftKeys.set(book, `draft-${++draftCount}`);
  return draftKeys.get(book);
}
